#include "foc.h"
#include <math.h>

#define PI_F   3.14159265f
#define SQRT3_F 1.73205081f

static float clampf(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }
/* Average voltage lost to dead time follows the current sign; softened near zero current. */
static float dead_shift(float i, float d) { return d * clampf(i / 0.3f, -1.0f, 1.0f); }
static float wrap(float a) { while (a > PI_F) a -= 2.0f * PI_F; while (a < -PI_F) a += 2.0f * PI_F; return a; }

/* PI with clamping: the integrator stops while the output is limited in the same direction. */
static float pi_step(foc_pi_t *c, float err, float feed, float ts)
{
    float u = c->kp * err + c->sum + feed;
    float out = clampf(u, -c->limit, c->limit);
    if (u == out || (u > out && err < 0.0f) || (u < out && err > 0.0f)) c->sum += c->ki * err * ts;
    return out;
}

void foc_init(foc_t *f, const foc_config_t *cfg)
{
    static const foc_t zero = { { 0 } };
    const float wc = 2.0f * PI_F * 600.0f;                 /* current loop bandwidth, rad/s */
    const float wp = 2.0f * PI_F * 60.0f;                  /* PLL bandwidth, rad/s */
    *f = zero;
    f->cfg = *cfg;
    f->id.kp = f->iq.kp = wc * cfg->ls;                    /* pole-zero cancellation */
    f->id.ki = f->iq.ki = wc * cfg->rs;
    f->speed.kp = 0.06f; f->speed.ki = 1.2f; f->speed.limit = cfg->i_max;
    f->gamma = 600.0f / (cfg->flux * cfg->flux);
    f->pll_kp = 1.414f * wp; f->pll_ki = wp * wp;
    f->fx = cfg->flux;
}

void foc_start(foc_t *f) { f->state = FOC_START; f->timer = 0.0f; f->theta_ol = 0.0f; f->w_ol = 0.0f; }

/* Nonlinear flux observer (Lee et al., 2010) followed by a phase-locked loop. */
static void observe(foc_t *f, float ial, float ibe)
{
    const foc_config_t *c = &f->cfg;
    float ex = f->fx - c->ls * ial, ey = f->fy - c->ls * ibe;            /* rotor flux estimate */
    float err = c->flux * c->flux - (ex * ex + ey * ey);                 /* its length is known */
    float g = 0.5f * f->gamma * err;
    float pe;
    f->fx += c->ts * (f->va_on - c->rs * ial + g * ex);
    f->fy += c->ts * (f->vb_on - c->rs * ibe + g * ey);
    ex = f->fx - c->ls * ial; ey = f->fy - c->ls * ibe;
    f->theta = wrap(f->theta + c->ts * f->w);                            /* predict to this sample, then correct */
    pe = (ey * cosf(f->theta) - ex * sinf(f->theta)) / c->flux;          /* sin of the angle error */
    pe = clampf(pe, -1.0f, 1.0f);
    f->w += c->ts * f->pll_ki * pe;
    f->theta = wrap(f->theta + c->ts * f->pll_kp * pe);
    if (f->state == FOC_RUN) {                  /* wrong flux length, or speed far below the command: rotor lost */
        int bad = fabsf(err) > 0.6f * c->flux * c->flux || f->w < 0.5f * f->w_ref - 10.0f;
        f->bad_time = bad ? f->bad_time + c->ts : 0.0f;
        if (f->bad_time > 0.2f) { f->state = FOC_FAULT; f->fault = FOC_LOST_ROTOR; }
    }
}

void foc_step(foc_t *f, float ia, float ib, float vdc, float rpm, float duty[3])
{
    const foc_config_t *c = &f->cfg;
    const float ial = ia, ibe = (ia + 2.0f * ib) / SQRT3_F;              /* Clarke */
    float th, w, cs, sn, id, iq, vd, vq, va, vb, vc, mid, hi, lo, vmax = vdc / SQRT3_F * 0.95f;
    const float dt = c->dead_time / c->ts;

    duty[0] = duty[1] = duty[2] = 0.5f;
    if (ial * ial + ibe * ibe > c->i_trip * c->i_trip) { f->state = FOC_FAULT; f->fault = FOC_OVERCURRENT; }
    if (f->state == FOC_IDLE || f->state == FOC_FAULT) { f->va = f->vb = f->va_on = f->vb_on = 0.0f; return; }
    observe(f, ial, ibe);
    f->va_on = f->va; f->vb_on = f->vb;                                  /* PWM applies a result one period later */
    if (f->state == FOC_FAULT) { f->va = f->vb = f->va_on = f->vb_on = 0.0f; return; }

    if (f->state == FOC_START) {                                         /* rotate a fixed current vector */
        f->timer += c->ts;
        f->w_ol = c->w_switch * clampf((f->timer - 0.15f) / c->start_time, 0.0f, 1.0f);
        f->theta_ol = wrap(f->theta_ol + c->ts * f->w_ol);
        th = f->theta_ol; w = f->w_ol;
        f->id_ref = 0.0f; f->iq_ref = c->i_start * clampf(f->timer / 0.1f, 0.0f, 1.0f);
        if (f->timer > 0.15f + c->start_time + 0.15f) {                  /* hand over without a current step */
            float d = wrap(f->theta_ol - f->theta);
            f->iq_ref = c->i_start * cosf(d); f->id_ref = -c->i_start * sinf(d);
            f->speed.sum = f->iq_ref; f->w_ref = f->w; f->state = FOC_RUN;
            f->id.sum = 0.0f; f->iq.sum = 0.0f;
            th = f->theta; w = f->w;
        }
    } else {
        th = f->theta; w = f->w;
        if (++f->divider >= 10) {                                        /* speed loop at one tenth of the rate */
            const float ts = 10.0f * c->ts, target = fmaxf(rpm, 0.0f) * (float)c->pole_pairs * PI_F / 30.0f;
            const float ramp = 4000.0f * ts;                             /* electrical rad/s per step */
            f->divider = 0;
            f->w_ref += clampf(target - f->w_ref, -ramp, ramp);
            f->iq_ref = pi_step(&f->speed, f->w_ref - f->w, 0.0f, ts);
            f->id_ref *= 0.98f;
        }
    }
    cs = cosf(th); sn = sinf(th);
    id = cs * ial + sn * ibe; iq = -sn * ial + cs * ibe;                 /* Park */
    f->id.limit = vmax;
    vd = pi_step(&f->id, f->id_ref - id, -w * c->ls * iq, c->ts);
    f->iq.limit = sqrtf(clampf(vmax * vmax - vd * vd, 0.0f, vmax * vmax));
    vq = pi_step(&f->iq, f->iq_ref - iq, w * (c->ls * id + (f->state == FOC_RUN ? c->flux : 0.0f)), c->ts);

    th += 1.5f * c->ts * w;                                              /* the voltage acts 1.5 periods later */
    cs = cosf(th); sn = sinf(th);
    f->va = cs * vd - sn * vq; f->vb = sn * vd + cs * vq;                /* inverse Park */
    va = f->va; vb = -0.5f * f->va + 0.5f * SQRT3_F * f->vb; vc = -va - vb;
    hi = fmaxf(va, fmaxf(vb, vc)); lo = fminf(va, fminf(vb, vc)); mid = 0.5f * (hi + lo); /* space-vector offset */
    duty[0] = clampf(0.5f + (va - mid) / vdc + dead_shift(ia, dt), 0.0f, 1.0f);
    duty[1] = clampf(0.5f + (vb - mid) / vdc + dead_shift(ib, dt), 0.0f, 1.0f);
    duty[2] = clampf(0.5f + (vc - mid) / vdc + dead_shift(-ia - ib, dt), 0.0f, 1.0f);
}

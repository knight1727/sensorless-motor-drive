/* Simulated motor, inverter and sensors around the real controller code.
 * usage: sim run <rpm> <load Nm> <rs factor> <ls factor> <seed>   -> JSON trace
 *        sim starts <count> <seed> | sim speeds | sim params               -> JSON study */
#include "../firmware/foc.h"
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define PI 3.14159265358979323846
#define VDC 48.0
#define TS 1e-4
#define SUB 20

static const foc_config_t CFG = { 0.12f, 0.25e-3f, 0.0125f, 4, (float)TS, 15.0f, 28.0f, 9.0f, 210.0f, 0.5f, 0.9e-6f };
static const double J = 2e-4, B = 2e-5, DEAD = 1e-6;

typedef struct { double rs, ls, flux, id, iq, wm, th, load; uint32_t rnd; double noise; } plant_t;
typedef struct { double rms_angle, max_angle, speed, speed_dev, settle; int ok, fault; } result_t;

static double uni(uint32_t *s) { uint32_t t = (*s += 0x6d2b79f5u); t = (t ^ (t >> 15)) * (t | 1u); t ^= t + (t ^ (t >> 7)) * (t | 61u); return ((t ^ (t >> 14)) >> 0) / 4294967296.0; }
static double gauss(uint32_t *s) { double a = 1.0 - uni(s), b = uni(s); return sqrt(-2.0 * log(a)) * cos(2 * PI * b); }
static double wrapd(double a) { return a - 2 * PI * floor((a + PI) / (2 * PI)); }
static void phases(const plant_t *m, double i[3]) { double e = 4 * m->th, al = cos(e) * m->id - sin(e) * m->iq, be = sin(e) * m->id + cos(e) * m->iq; i[0] = al; i[1] = -0.5 * al + 0.5 * sqrt(3.0) * be; i[2] = -i[0] - i[1]; }
static float adc(plant_t *m, double i) { const double lsb = 66.0 / 4096.0; return (float)(floor((i + m->noise * gauss(&m->rnd)) / lsb + 0.5) * lsb); }

static void plant_step(plant_t *m, const float duty[3])
{
    double i[3], v[3], al, be, h = TS / SUB; int k, p;
    for (k = 0; k < SUB; k++) {
        double e = 4 * m->th, we = 4 * m->wm, vd, vq, te, drag;
        phases(m, i);
        for (p = 0; p < 3; p++) v[p] = VDC * duty[p] - VDC * DEAD / TS * tanh(i[p] / 0.2); /* dead time; the controller assumes 0.9 us */
        al = (2 * v[0] - v[1] - v[2]) / 3; be = (v[1] - v[2]) / sqrt(3.0);
        vd = cos(e) * al + sin(e) * be; vq = -sin(e) * al + cos(e) * be;
        m->id += h * (vd - m->rs * m->id + we * m->ls * m->iq) / m->ls;
        m->iq += h * (vq - m->rs * m->iq - we * (m->ls * m->id + m->flux)) / m->ls;
        te = 1.5 * 4 * m->flux * m->iq;
        drag = m->load * tanh(m->wm / 0.5) + B * m->wm;
        m->wm += h * (te - drag) / J; m->th += h * m->wm;
    }
}
/* One run: start at no more than 40 % load, reach the speed, then full load from t = 2 s. */
static result_t simulate(double rpm, double load, double kr, double kl, uint32_t seed, double seconds, int trace)
{
    plant_t m; foc_t f; result_t r; float duty[3] = { 0.5f, 0.5f, 0.5f }, next[3]; double i[3], sum = 0, ws = 0, w2 = 0; int n, N = (int)(seconds / TS), cnt = 0, from = (int)((seconds - 0.6) / TS);
    memset(&m, 0, sizeof m); memset(&r, 0, sizeof r);
    m.rs = CFG.rs * kr; m.ls = CFG.ls * kl; m.flux = CFG.flux; m.rnd = seed; m.noise = 0.05; m.th = 2 * PI * uni(&m.rnd);
    foc_init(&f, &CFG); foc_start(&f);
    if (trace) printf("[");
    for (n = 0; n < N; n++) {
        double t = n * TS, err;
        m.load = load * (t < 2.0 ? 0.4 : 1.0);
        phases(&m, i);
        foc_step(&f, adc(&m, i[0]), adc(&m, i[1]), (float)VDC, (float)rpm, next); /* new duty is used one period later */
        plant_step(&m, duty); memcpy(duty, next, sizeof duty);
        err = wrapd(f.theta - 4 * (m.th - TS * m.wm)) * 180 / PI;
        if (n >= from) { sum += err * err; if (fabs(err) > r.max_angle) r.max_angle = fabs(err); ws += m.wm; w2 += m.wm * m.wm; cnt++; }
        if (trace && n % 50 == 0) printf("%s[%.3f,%.1f,%.1f,%.2f,%.2f,%d]", n ? "," : "", t, m.wm * 30 / PI, f.w * 30 / PI / 4, err, m.iq, (int)f.state);
    }
    if (trace) printf("]");
    r.rms_angle = sqrt(sum / cnt); r.speed = ws / cnt * 30 / PI; r.speed_dev = sqrt(fabs(w2 / cnt - (ws / cnt) * (ws / cnt))) * 30 / PI;
    r.fault = f.fault; r.ok = f.state == FOC_RUN && fabs(r.speed - rpm) < 0.02 * rpm + 5 && r.rms_angle < 25;
    return r;
}
static void print(const result_t *r) { printf("\"ok\":%d,\"fault\":%d,\"angle\":%.3f,\"worst\":%.3f,\"speed\":%.2f,\"ripple\":%.3f", r->ok, r->fault, r->rms_angle, r->max_angle, r->speed, r->speed_dev); }

int main(int c, char **a)
{
    result_t r; int k, q;
    if (c == 7 && !strcmp(a[1], "run")) { printf("{\"trace\":"); r = simulate(atof(a[2]), atof(a[3]), atof(a[4]), atof(a[5]), (uint32_t)strtoul(a[6], 0, 10), 3.5, 1); printf(","); print(&r); printf("}\n"); return 0; }
    if (c == 4 && !strcmp(a[1], "starts")) {
        uint32_t s = (uint32_t)strtoul(a[3], 0, 10), first = s * 1000u; int n = atoi(a[2]), good = 0; printf("{\"runs\":[");
        for (k = 0; k < n; k++) { double rpm = 500 + 2500 * uni(&s), load = 0.7 * uni(&s), kr = 0.8 + 0.6 * uni(&s), kl = 0.8 + 0.4 * uni(&s); r = simulate(rpm, load, kr, kl, first + (uint32_t)k, 3.5, 0); good += r.ok; printf("%s{\"rpm\":%.0f,\"load\":%.3f,\"rs\":%.3f,\"ls\":%.3f,", k ? "," : "", rpm, load, kr, kl); print(&r); printf("}"); }
        printf("],\"good\":%d,\"count\":%d}\n", good, n); return 0;
    }
    if (c == 2 && !strcmp(a[1], "speeds")) {
        static const double v[] = { 100, 200, 300, 500, 750, 1000, 1500, 2000, 2500, 3000 }, l[] = { 0.05, 0.7 }; printf("[");
        for (q = 0; q < 2; q++) for (k = 0; k < 10; k++) { r = simulate(v[k], l[q], 1, 1, 5, 4.0, 0); printf("%s{\"rpm\":%.0f,\"load\":%.2f,", k || q ? "," : "", v[k], l[q]); print(&r); printf("}"); }
        printf("]\n"); return 0;
    }
    if (c == 2 && !strcmp(a[1], "params")) {
        static const double v[] = { 0.6, 0.8, 1.0, 1.2, 1.4, 1.6 }, s[] = { 300, 1500 }; printf("[");
        for (q = 0; q < 4; q++) for (k = 0; k < 6; k++) { int ind = q >= 2; r = simulate(s[q % 2], 0.5, ind ? 1 : v[k], ind ? v[k] : 1, 5, 4.0, 0); printf("%s{\"what\":\"%s\",\"factor\":%.1f,\"rpm\":%.0f,", k || q ? "," : "", ind ? "ls" : "rs", v[k], s[q % 2]); print(&r); printf("}"); }
        printf("]\n"); return 0;
    }
    fprintf(stderr, "see the usage note in sim.c\n"); return 2;
}

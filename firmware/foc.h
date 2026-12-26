/* Sensorless field-oriented control of a surface-mount PMSM.
 * Portable C99, single precision, no heap, no global state. Call foc_step() once per PWM period. */
#ifndef FOC_H
#define FOC_H

typedef struct {
    float rs, ls, flux;         /* ohm, H, Wb */
    int   pole_pairs;
    float ts;                   /* control period, s */
    float i_max, i_trip;        /* A */
    float i_start;              /* start-up current, A */
    float w_switch;             /* electrical speed for leaving open loop, rad/s */
    float start_time;           /* open-loop ramp, s */
    float dead_time;            /* inverter dead time, s */
} foc_config_t;

typedef enum { FOC_IDLE, FOC_START, FOC_RUN, FOC_FAULT } foc_state_t;
typedef enum { FOC_OK, FOC_OVERCURRENT, FOC_LOST_ROTOR } foc_fault_t;

typedef struct { float kp, ki, sum, limit; } foc_pi_t;

typedef struct {
    foc_config_t cfg;
    foc_state_t state;
    foc_fault_t fault;
    foc_pi_t id, iq, speed;
    float fx, fy;               /* observer: total stator flux */
    float gamma;                /* observer gain */
    float theta, w;             /* PLL angle (rad) and electrical speed (rad/s) */
    float pll_kp, pll_ki;
    float theta_ol, w_ol, timer;
    float id_ref, iq_ref, w_ref;
    float va, vb;               /* voltage computed in this period */
    float va_on, vb_on;         /* voltage that acted during the last sampling interval */
    float bad_time;
    int   divider;
} foc_t;

void foc_init(foc_t *f, const foc_config_t *cfg);
void foc_start(foc_t *f);
/* ia, ib: measured phase currents. vdc: bus voltage. rpm: speed command. duty: three results, 0..1. */
void foc_step(foc_t *f, float ia, float ib, float vdc, float rpm, float duty[3]);
#endif

// SPDX-License-Identifier: Apache-2.0
export class FixedClock {
  #advancing = false;
  constructor({step = 1/120, maxFrame = 0.25, maxSteps = 32, snapTolerance = 0} = {}) {
    if (!(Number.isFinite(step) && step > 0 && Number.isFinite(maxFrame) && maxFrame > 0 &&
      Number.isSafeInteger(maxSteps) && maxSteps > 0 && Number.isFinite(snapTolerance) &&
      snapTolerance >= 0 && snapTolerance < step / 2)) {
      throw new RangeError('invalid fixed clock limits');
    }
    // Opt-in timestamp snapping repays its signed drift.
    Object.assign(this, {step, maxFrame, maxSteps, snapTolerance,
      drift:0, accumulator:0, paused:false, ticks:0});
  }
  reset() {
    if (this.#advancing) throw new Error('cannot reset during an update');
    this.accumulator = 0; this.drift = 0; this.ticks = 0;
  }
  setPaused(paused) { this.paused = Boolean(paused); this.accumulator = 0; this.drift = 0; }
  advance(seconds, update, timeScale = 1) {
    if (this.#advancing) throw new Error('recursive clock advance');
    if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(timeScale) || timeScale < 0 || timeScale > 4) {
      throw new RangeError('invalid elapsed time or time scale');
    }
    if (this.paused || timeScale === 0) return {steps:0, alpha:1, dropped:0};
    const frame = Math.min(seconds, this.maxFrame);
    let clamped = frame;
    let drift = this.drift;
    if (this.snapTolerance > 0) {
      const whole = Math.round(clamped / this.step);
      const candidateDrift = this.drift + clamped - whole * this.step;
      if (timeScale === 1 && whole >= 1 && Math.abs(candidateDrift) < this.snapTolerance) {
        drift = candidateDrift;
        clamped = whole * this.step;
      } else {
        // Repay the signed remainder on the next unsnapped frame. Never let
        // rounded 59/61 Hz timestamps accumulate an unbounded clock-rate error.
        const payable = clamped + this.drift;
        if (payable < 0) {
          // A zero or very short frame cannot repay a negative timing debt.
          // Keep the remainder for future frames instead of discarding time.
          clamped = 0;
          drift = payable;
        } else {
          clamped = payable;
          drift = 0;
        }
      }
    }
    // Classify the entire frame once. Applying a different rounding rule to
    // discarded ticks could leave a whole tick payable on a zero-time frame.
    const total = this.accumulator + clamped * timeScale;
    const phase = total / this.step;
    const whole = Math.floor(phase);
    const fraction = phase - whole;
    const nearNext = 1 - fraction <= Math.min(1e-10, 1e-12 / this.step);
    const due = nearNext ? whole + 1 : whole;
    const limit = Math.min(due, this.maxSteps);
    const dropped = (seconds - frame) * timeScale + (due - limit) * this.step;
    if (!Number.isSafeInteger(due) || !Number.isSafeInteger(this.ticks + limit) || !Number.isFinite(dropped)) {
      throw new RangeError('unrepresentable clock budget');
    }
    this.drift = drift;
    this.accumulator = nearNext ? 0 : fraction * this.step;
    this.#advancing = true;
    let steps = 0;
    try {
      while (steps < limit) {
        update(this.step);
        this.ticks++; steps++;
        if (this.paused) return {steps, alpha:1, dropped};
      }
    } catch (error) {
      this.setPaused(true);
      throw error;
    } finally {
      this.#advancing = false;
    }
    return {steps, alpha:this.accumulator / this.step, dropped};
  }
}

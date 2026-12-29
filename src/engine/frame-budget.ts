/** Ignore single slow frames. Step down quickly under sustained load, then
 * wait for several good windows before trying a sharper image again. */
export class FrameBudget {
  scale = 1
  private total = 0
  private count = 0
  private good = 0
  private settling = 6

  observe(dt: number): boolean {
    if (!(dt > 0) || dt > 0.25) return false
    if (this.settling > 0) {
      this.settling--
      return false
    }
    this.total += Math.min(dt, 0.075)
    if (++this.count < 24) return false
    const mean = this.total / this.count
    this.total = this.count = 0
    const previous = this.scale
    this.good = mean < 0.0184 ? this.good + 1 : 0
    if (mean > 0.0235) this.scale = Math.max(0.56, this.scale - (mean > 0.038 ? 0.17 : 0.09))
    if (this.good >= 6) {
      this.scale = Math.min(1, this.scale + 0.075)
      this.good = 0
    }
    if (previous === this.scale) return false
    this.settling = 8
    return true
  }
}

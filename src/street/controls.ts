export type Action =
  | "focus"
  | "fire"
  | "pause"
  | "reload"
  | "reset"
  | "sound"
  | "stance"
  | "center";
export class Controls {
  private keys = new Set<string>();
  private stick?: number;
  private lens?: number;
  private origin = { x: 0, y: 0 };
  private look = { x: 0, y: 0 };
  private dx = 0;
  private dy = 0;
  private fireId?: number;
  private pad = document.querySelector<HTMLElement>("#pad")!;
  private knob = document.querySelector<HTMLElement>("#knob")!;
  private strength = 0;
  private pointerFire = false;
  get firing() {
    return this.pointerFire || this.keys.has("Space");
  }
  get axis() {
    if (this.stick !== undefined)
      return { x: this.dx, y: this.dy, amount: this.strength };
    const down = (a: string, b: string) =>
      Number(this.keys.has(a) || this.keys.has(b));
    const x = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
    const y = down("KeyW", "ArrowUp") - down("KeyS", "ArrowDown");
    const m = Math.hypot(x, y);
    return {
      x: x / (m || 1),
      y: y / (m || 1),
      amount: m ? (down("ShiftLeft", "ShiftRight") ? 1 : 0.55) : 0,
    };
  }
  clear() {
    this.keys.clear();
    this.pointerFire = false;
    this.stick = this.lens = this.fireId = undefined;
    this.strength = this.dx = this.dy = 0;
    this.pad.removeAttribute("style");
    this.pad.classList.remove("moving");
    this.knob.removeAttribute("style");
  }
  constructor(
    private action: (a: Action) => void,
    private rotate: (dx: number, dy: number) => void,
  ) {
    const area = document.querySelector<HTMLElement>("#play")!;
    const move = (e: PointerEvent) => {
      if (e.pointerId === this.stick) {
        const x = e.clientX - this.origin.x,
          y = e.clientY - this.origin.y;
        const m = Math.hypot(x, y);
        this.dx = x / (m || 1);
        this.dy = -y / (m || 1);
        this.strength = Math.max(0, Math.min(1, (m - 5) / 61));
        const length = Math.min(37, m);
        this.knob.style.transform =
          "translate(" + this.dx * length + "px," + -this.dy * length + "px)";
      } else if (e.pointerId === this.lens || e.pointerId === this.fireId) {
        const unit = Math.min(innerWidth, innerHeight);
        this.rotate(
          (e.clientX - this.look.x) / unit,
          (e.clientY - this.look.y) / unit,
        );
        this.look = { x: e.clientX, y: e.clientY };
      }
    };
    area.addEventListener("pointerdown", (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>("button");
      if (button && button.id !== "fire") return;
      if (e.button === 2) {
        this.action("focus");
        return;
      }
      e.preventDefault();
      area.setPointerCapture(e.pointerId);
      if (
        button ||
        (e.pointerType === "mouse" &&
          e.button === 0 &&
          area.classList.contains("focused"))
      ) {
        this.fireId = e.pointerId;
        this.pointerFire = true;
        this.action("fire");
        this.look = { x: e.clientX, y: e.clientY };
      } else if (
        e.pointerType !== "mouse" &&
        e.clientX < innerWidth * 0.48 &&
        e.clientY > innerHeight * 0.27 &&
        this.stick === undefined
      ) {
        this.stick = e.pointerId;
        this.origin = { x: e.clientX, y: e.clientY };
        this.pad.classList.add("moving");
        this.pad.style.left = e.clientX + "px";
        this.pad.style.top = e.clientY + "px";
      } else if (this.lens === undefined) {
        this.lens = e.pointerId;
        this.look = { x: e.clientX, y: e.clientY };
      }
    });
    area.addEventListener("pointermove", move);
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.stick) {
        this.stick = undefined;
        this.pad.classList.remove("moving");
        this.pad.removeAttribute("style");
        this.knob.removeAttribute("style");
        this.dx = this.dy = this.strength = 0;
      }
      if (e.pointerId === this.lens) this.lens = undefined;
      if (e.pointerId === this.fireId) {
        this.fireId = undefined;
        this.pointerFire = false;
      }
    };
    for (const event of [
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const)
      area.addEventListener(event, up);
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("gesturestart", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.code === "Space") e.preventDefault();
      this.keys.add(e.code);
      const binds: Record<string, Action> = {
        Space: "fire",
        KeyE: "focus",
        Escape: "pause",
        KeyR: "reload",
        KeyQ: "stance",
        KeyC: "center",
        KeyM: "sound",
      };
      if (binds[e.code]) this.action(binds[e.code]);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    document
      .querySelectorAll<HTMLButtonElement>("button[data-act]")
      .forEach((b) =>
        b.addEventListener("click", () => {
          b.blur();
          this.action(b.dataset.act as Action);
        }),
      );
  }
}

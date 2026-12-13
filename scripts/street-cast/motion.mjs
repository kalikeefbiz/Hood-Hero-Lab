import { Quaternion } from "three";
// Blendable source takes. Preserve the protagonist's own finger keys on his
// right hand, but restore the independently authored moving left arm. Convert
// frame-local deltas to his rest skeleton once, at packaging time.
export function motions(a, library) {
  const doc = a.doc;
  const source = library.getRoot().listAnimations();
  const own = a.root.listAnimations();
  for (const name of ["Walk", "AimOneHand", "AimRaised"]) {
    const take = source.find((m) => m.getName() === name);
    const into = own.find((m) => m.getName() === name);
    const use = (n) =>
      name === "Walk" ||
      (n.endsWith("_l") && !/hip|pelvis|thigh|knee|calf|foot|ball/.test(n));
    for (const channel of into.listChannels()) {
      if (use(channel.getTargetNode().getName())) {
        const sampler = channel.getSampler();
        channel.dispose();
        sampler.dispose();
      }
    }
    const times = new Map();
    for (const c of take.listChannels()) {
      const n = c.getTargetNode(),
        path = c.getTargetPath();
      const target = a.nodes.get(n.getName());
      if (!target || !use(n.getName()) || path === "scale") continue;
      const sampler = c.getSampler(),
        keys = sampler.getInput(),
        values = sampler.getOutput();
      if (!times.has(keys))
        times.set(keys, a.accessor("SCALAR", keys.getArray().slice()));
      const q = new Quaternion(),
        r = new Quaternion()
          .fromArray(n.getRotation())
          .invert()
          .multiply(new Quaternion().fromArray(target.getRotation()));
      const offset = target
        .getTranslation()
        .map((k, i) => k - n.getTranslation()[i]);
      const out = [];
      for (let i = 0; i < values.getCount(); i++) {
        const key = values.getElement(i, []);
        if (path === "rotation")
          out.push(...q.fromArray(key).multiply(r).normalize().toArray());
        else out.push(...key.map((k, j) => k + offset[j]));
      }
      const data = doc
        .createAnimationSampler()
        .setInterpolation(sampler.getInterpolation())
        .setInput(times.get(keys))
        .setOutput(a.accessor(values.getType(), new Float32Array(out)));
      into
        .addSampler(data)
        .addChannel(
          doc
            .createAnimationChannel()
            .setTargetPath(path)
            .setTargetNode(target)
            .setSampler(data),
        );
    }
  }
  for (const anim of own) {
    if (
      !/^(Idle|Walk$|Run$|RunWeaponLow|Squat|Aim|Draw|Reload|Stop$|Turn)/.test(
        anim.getName(),
      )
    ) {
      for (const child of [...anim.listChannels(), ...anim.listSamplers()])
        child.dispose();
      anim.dispose();
    }
  }
}

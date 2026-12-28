type Ease = 'ease-in' | 'ease-out' | 'ease-in-out' | 'linear';
type Part = {
  d: string | string[];
  width?: number;
  stroke?: string;
  fill?: string;
  at?: number[];
  ease?: Ease | Ease[];
  delay?: number;
  x?: number[];
  y?: number[];
  rotate?: number[];
  scaleX?: number[];
  scaleY?: number[];
  opacity?: number[];
};

export type IconDefinition = {
  trigger: 'static' | 'hover' | 'click' | 'toggle' | 'success' | 'drag';
  ms: number;
  parts: Part[];
};

function ease(t: number, curve: Ease) {
  switch (curve) {
    case 'linear':
      return t;
    case 'ease-in':
      return t ** 3;
    case 'ease-out':
      return 1 - (1 - t) ** 3;
    case 'ease-in-out':
      return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  }
}

function segment(part: Part, t: number, length: number) {
  const { at, ease: curve } = part;
  const i = Math.min(
    length - 2,
    at ? at.findLastIndex((time) => time <= t) : Math.floor(t * (length - 1)),
  );
  // Short tracks hold their final pose while the rest of the icon finishes.
  const fraction = at ? Math.min(1, (t - at[i]) / (at[i + 1] - at[i])) : t * (length - 1) - i;
  const easing = Array.isArray(curve) ? curve[i + 1] : curve;
  return { i, fraction: ease(fraction, easing ?? (length === 2 ? 'ease-in-out' : 'ease-out')) };
}

// Only compatible SVG commands are paired. Keep the command letters and interpolate coordinates.
const coordinate = /-?\d+(?:\.\d+)?/g;
function pathAt(part: Part, t: number) {
  const paths = part.d;
  if (typeof paths === 'string') return paths;
  if (t === 0) return paths[0];
  if (t === 1) return paths[paths.length - 1];
  const { i, fraction } = segment(part, t, paths.length);
  const from = paths[i],
    to = paths[i + 1];
  if (from === to) return from;
  const target = to.match(coordinate)!;
  let index = 0;
  return from.replace(coordinate, (value) => {
    const end = target[index++];
    return end === value
      ? value
      : String(
          Math.round((Number(value) + (Number(end) - Number(value)) * fraction) * 10000) / 10000,
        );
  });
}

export function iconFrame(part: Part, progress: number, duration: number) {
  const delay = part.delay ?? 0;
  const t = delay ? Math.max(0, (progress * duration - delay) / (duration - delay)) : progress;
  function sample(values: number[] | undefined, initial: number) {
    if (!values) return initial;
    if (t === 0) return values[0];
    if (t === 1) return values[values.length - 1];
    const { i, fraction } = segment(part, t, values.length);
    return values[i] + (values[i + 1] - values[i]) * fraction;
  }
  const x = sample(part.x, 0),
    y = sample(part.y, 0),
    angle = sample(part.rotate, 0);
  const sx = sample(part.scaleX, 1),
    sy = sample(part.scaleY, 1);
  const transform =
    angle || sx !== 1 || sy !== 1
      ? `translate(${12 + x} ${12 + y}) rotate(${-angle}) scale(${sx} ${sy}) translate(-12 -12)`
      : x || y
        ? `translate(${x} ${y})`
        : undefined;
  return { d: pathAt(part, t), transform, opacity: sample(part.opacity, 1) };
}

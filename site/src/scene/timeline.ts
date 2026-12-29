const smooth = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
export function timeline(seconds: number) {
  const t = ((seconds % 24) + 24) % 24,
    back = 1 - smooth(22, 24, t);
  return {
    mix: smooth(13, 19, t) * back,
    focus: smooth(3.8, 6, t) * (1 - smooth(13, 17, t)),
    first: smooth(7, 9, t),
    second: smooth(8.8, 10.8, t),
    edges: smooth(13, 18, t) * back,
    errors: smooth(4, 5, t) * back,
    correctFocus: t >= 11 && t < 22,
    turn: 0.10 * Math.sin((Math.PI * t) / 12) * (1 - smooth(13, 19, t)),
  };
}
export function graphGuess(
  index: number,
  n: number,
  focus: number,
  state: ReturnType<typeof timeline>,
) {
  return (
    (index === focus && state.correctFocus) || index + 0.5 <= n * state.mix
  );
}

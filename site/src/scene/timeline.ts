const smooth = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
export function timeline(seconds: number) {
  const t = ((seconds % 26) + 26) % 26;
  const answer = 1 - smooth(2, 4, t);
  const story = t - 2;
  return {
    mix: smooth(13, 19, story) + answer,
    focus: smooth(3.8, 6, story) * (1 - smooth(13, 17, story)),
    first: smooth(7, 9, story),
    second: smooth(8.8, 10.8, story),
    edges: smooth(13, 18, story) + answer,
    errors: smooth(4, 5, story) + answer,
    correctFocus: story >= 11,
    turn: 0.1 * Math.sin((Math.PI * t) / 13),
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

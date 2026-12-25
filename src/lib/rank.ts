type Score = number | null | undefined;

// Xếp từ cao xuống thấp. Bằng điểm thì so tiếp giá trị sau, chưa có điểm thì xếp cuối.
export function sortByScores<T>(items: T[], scores: (item: T) => Score[]): T[] {
  return items
    .map((item) => ({
      item,
      scores: scores(item).map((value) =>
        value === null || value === undefined ? -Infinity : Number(value)
      ),
    }))
    .sort((a, b) => {
      const place = a.scores.findIndex((value, i) => value !== b.scores[i]);
      return place === -1 ? 0 : b.scores[place] - a.scores[place];
    })
    .map(({ item }) => item);
}

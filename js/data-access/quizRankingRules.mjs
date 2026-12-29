export function calculateQuizResult(selectedIndices, correctIndices) {
  if (!Array.isArray(selectedIndices) || !Array.isArray(correctIndices) ||
      selectedIndices.length < 1 || selectedIndices.length > 10 ||
      selectedIndices.length !== correctIndices.length ||
      selectedIndices.some((value) => !Number.isInteger(value) || value < 0 || value > 3) ||
      correctIndices.some((value) => !Number.isInteger(value) || value < 0 || value > 3)) {
    throw new TypeError('Respostas da partida inválidas.');
  }
  const correctAnswers = selectedIndices.reduce((sum, answer, index) =>
    sum + Number(answer === correctIndices[index]), 0);
  return {
    correctAnswers,
    totalQuestions: selectedIndices.length,
    points: correctAnswers * 10,
    perfect: correctAnswers === selectedIndices.length,
  };
}

export function compareLeaderboardEntries(a, b) {
  return (b.points - a.points) || (b.correctAnswers - a.correctAnswers) ||
    (b.perfectGames - a.perfectGames) || a.publicName.localeCompare(b.publicName, 'pt-BR');
}

export function rankLeaderboardEntries(entries) {
  return [...entries].sort(compareLeaderboardEntries).map((entry, index) => ({
    ...entry,
    position: index + 1,
  }));
}

export function isValidLeaderboardEntry(row) {
  return Boolean(row && typeof row.public_name === 'string' && row.public_name.trim() &&
    Number.isSafeInteger(Number(row.position)) && Number(row.position) > 0 &&
    ['total_points', 'correct_answers', 'games_played', 'perfect_games'].every((key) =>
      Number.isSafeInteger(Number(row[key])) && Number(row[key]) >= 0));
}

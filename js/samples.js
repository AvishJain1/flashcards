// Starter decks. Each row is [front, back]; cloze rows hide the {{marked}} words.
export const SAMPLES = [
  { name: 'Capital cities', about: 'Ones people mix up', type: 'both', rows: [['Australia', 'Canberra'], ['Canada', 'Ottawa'], ['Brazil', 'Brasília'], ['Turkey', 'Ankara'], ['New Zealand', 'Wellington'], ['Switzerland', 'Bern'], ['Morocco', 'Rabat'], ['Vietnam', 'Hanoi'], ['Kazakhstan', 'Astana'], ['Myanmar', 'Naypyidaw'], ['Nigeria', 'Abuja'], ['Pakistan', 'Islamabad']] },
  { name: 'How memory works', about: 'Why this app asks when it asks', type: 'cloze', rows: [
    ['Pulling an answer out of memory strengthens it more than {{rereading}} does.', 'This is called the testing effect.'],
    ['Reviews spread over time beat reviews bunched together. This is the {{spacing}} effect.', ''],
    ['In 1885, {{Hermann Ebbinghaus}} published the first {{forgetting curve}}.', 'He tested himself on nonsense syllables.'],
    ['The best moment to review a card is just before you would {{forget}} it.', ''],
    ['Mixing topics in one sitting is called {{interleaving}}.', ''],
    ['A good flashcard asks for {{one}} thing.', 'Split long answers into several cards.']] },
  { name: 'Greek letters', about: 'Lower case, name on the back', type: 'basic', rows: [['α', 'alpha'], ['β', 'beta'], ['γ', 'gamma'], ['δ', 'delta'], ['ε', 'epsilon'], ['ζ', 'zeta'], ['η', 'eta'], ['θ', 'theta'], ['λ', 'lambda'], ['μ', 'mu'], ['ξ', 'xi'], ['π', 'pi'], ['ρ', 'rho'], ['σ', 'sigma'], ['φ', 'phi'], ['χ', 'chi'], ['ψ', 'psi'], ['ω', 'omega']] },
];

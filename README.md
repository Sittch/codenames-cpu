# Codenames CPU

Play Codenames in the browser with a CPU in any seat: spymaster, sole guesser, or one guesser among several.

```sh
npm start        # http://localhost:3000  (PORT=8080 npm start to change it)
npm test         # rules, clue legality, and full CPU-vs-CPU games
npm run eval     # self-play benchmark
```

Needs Node 20 or later. There is nothing to install, no build step and no API key. The CPU runs in the page, so `public/` can go on any static host.

## Ways to play

| Setup | You | CPU |
| --- | --- | --- |
| I guess | guess for red | red spymaster, all of blue |
| I give clues | red spymaster | red guesser, all of blue |
| I guess with a CPU partner | final say on red's guesses | red spymaster, a red guesser that marks its picks, all of blue |
| A group, one device | both spymasters and guessers | one extra guesser per team |
| Choose every seat | anything | anything, including CPU vs CPU |

As spymaster, press **Suggest clues** to see ideas with their target words, odds and the word most likely to go wrong. The panel stays open on later turns until you hide it.

You can also pick each CPU's persona, set how bold their clues are, change their pace, and use your own word list. Games are saved in the browser. Everyone plays on one device; there is no online multiplayer.

## How the CPU thinks

`public/data` holds vectors for 36,000 words, in two halves: ConceptNet Numberbatch and GloVe. Related words have a high dot product.

- **Spymaster** (`chooseClue`): scores about 9,000 clue words. For each it estimates the chance that a teammate picks each card, then the expected gain of asking for 1, 2, 3… words, minus the cost of hitting a bystander, a rival or the assassin. It never gives a clue that shares a root with a face-up word.
- **Guesser** (`chooseGuess`): ranks cards by closeness to the clue, with small adjustments for unfinished earlier clues and for the rivals' clues. It gets only `publicView(game)`, which has no hidden colours, so it cannot cheat.

### Personas

Professor, Traveler, Film Buff, Cook, Coach and Dreamer live in `public/js/personas.js`. Each CPU seat gets a different one unless you choose. They differ in:

- **Source mix:** ConceptNet links words by meaning, GloVe by what appears together in text. Each persona blends them differently.
- **Interests:** links that run through a persona's topics look stronger to it, and it favours clues from its own world.
- **Private associations:** repeatable noise on uncertain links, new for each seat and game. Strong links are left alone, so obvious clues still work.
- **Vocabulary and risk.**

Suggestions for a human spymaster allow for the CPU guesser's interests, but not its private associations.

`npm run eval` plays every persona against every other. At 20 games per pairing (720 games), spymasters' clues were read exactly as intended 62% (Film Buff) to 85% (Cook) of the time, with the assassin hit in 2% to 10% of games. With no personas it is 100% and 0%. None of this has been measured with real people. `node tools/evaluate.js 20 coach` runs one spymaster.

## Layout

- `public/js/game.js`: rules
- `public/js/model.js`: word vectors and clue legality
- `public/js/cpu.js`: the CPU player; tuning constants are at the top
- `public/js/personas.js`: the six personas
- `public/js/app.js`: interface
- `tools/build_model.py`: rebuilds `public/data` (Python 3 with numpy)
- `tools/board-words.txt`: the board words; rebuild after editing

To rebuild the data, download these into one folder, then run `python3 tools/build_model.py FOLDER`:

- `nb.gz`: https://conceptnet.s3.amazonaws.com/downloads/2019/numberbatch/numberbatch-en-19.08.txt.gz
- `glove.gz`: https://github.com/piskvorky/gensim-data/releases/download/glove-wiki-gigaword-300/glove-wiki-gigaword-300.gz
- `wn.zip`: https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip
- `bad.txt`: https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en

## Credits

`public/data` is derived from [ConceptNet Numberbatch](https://github.com/commonsense/conceptnet-numberbatch) (CC BY-SA 4.0, so the derived data carries the same licence) and [GloVe](https://nlp.stanford.edu/projects/glove/) (PDDL). Clue candidates are filtered with WordNet.

This is an unofficial fan project, not affiliated with the makers of Codenames. The board words are an original list.

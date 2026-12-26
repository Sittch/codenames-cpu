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

You can also set how bold CPU clues are, change its pace, and use your own word list. Games are saved in the browser. Everyone plays on one device; there is no online multiplayer.

## How the CPU thinks

`public/data` holds vectors for 36,000 words, a blend of ConceptNet Numberbatch and GloVe. Related words have a high dot product.

- **Spymaster** (`chooseClue`): scores about 9,000 clue words. For each it estimates the chance that a teammate picks each card, then the expected gain of asking for 1, 2, 3… words, minus the cost of hitting a bystander, a rival or the assassin. It never gives a clue that shares a root with a face-up word.
- **Guesser** (`chooseGuess`): ranks cards by closeness to the clue, with small adjustments for unfinished earlier clues and for the rivals' clues. It gets only `publicView(game)`, which has no hidden colours, so it cannot cheat.

`npm run eval -- 150 path/to/other/vectors` pairs the spymaster with a guesser using different embeddings, a rough stand-in for a person who thinks differently. In 150 games per pairing, clearing 9 words took about 5 turns, with the assassin hit in 1% of games (GloVe-only guesser) or none (Numberbatch-only). It has not been measured with real people.

## Layout

- `public/js/game.js`: rules
- `public/js/model.js`: word vectors and clue legality
- `public/js/cpu.js`: the CPU player; tuning constants are at the top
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

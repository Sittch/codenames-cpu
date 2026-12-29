# Codenames: World Expo

Play Codenames in the browser with a CPU in any seat: spymaster, sole guesser, or one guesser among several. The words come in 3,142 languages, and the menus in 18.

**Play it: https://sittch.github.io/codenames-cpu/**

```sh
npm start        # http://localhost:3000  (PORT=8080 npm start to change it)
npm test         # rules, clue legality, and full CPU-vs-CPU games
npm run eval     # self-play benchmark
```

Needs Node 20 or later. There is nothing to install, no build step and no API key. The CPU runs in the page, so `public/` can go on any static host. Every push to `main` runs the tests, then deploys to GitHub Pages (`.github/workflows/pages.yml`).

## Ways to play

| Setup | You | CPU |
| --- | --- | --- |
| I guess | guess for red | red spymaster, all of blue |
| I give clues | red spymaster | red guesser, all of blue |
| I guess with a CPU partner | final say on red's guesses | red spymaster, a red guesser that marks its picks, all of blue |
| A group, one device | both spymasters and guessers | one extra guesser per team |
| Choose every seat | anything | anything, including CPU vs CPU |

As spymaster, press **Suggest clues** to see ideas with their target words, risk and the word most likely to go wrong. Sort them by best overall, lowest risk or most words. The panel and its order stay as you left them on later turns.

You can also pick each CPU's persona, set how bold their clues are, change their pace, and use your own word list. Games are saved in the browser. 

## Playing with friends online

Press **Play online**, pick a format and send the link. Friends can be teammates or rivals, CPUs fill the other seats, and extra people can watch. The same link brings back anyone who drops out.

There is no server. Each device holds the whole game and sends its moves through three free public MQTT relays (EMQX, HiveMQ and Mosquitto) at once, so one can fail without stopping play. Things to know:

- Messages are encrypted with a key that exists only in the link. Relays see IP addresses and timing, not names, clues or boards. Anyone with the link can join.
- The relays are meant for testing and promise no uptime. To use your own, edit `RELAYS` in `public/js/room.js`; any MQTT broker with WebSockets works.
- The last state of a game stays on the relays, still encrypted, until they clear it.
- Some work and school networks block the ports they use.
- It relies on trust: a player who opens the browser's developer tools could find the key.

`npm run check-relays` tests the real relays from your computer.

The page itself loads nothing from other sites, fonts included, and its content security policy allows connections only to itself and those relays. If you change `RELAYS`, change the policy in `public/index.html` too.

## Languages

Press the globe, or **Words in** when starting a game, and pick one language or several. With English, Spanish and Afrikaans, say, the board holds about eight words of each, every card names its language, and clues can be in any of the three. A clue may not translate a word on the board: no DOG for PERRO.

**You can give a clue in any language**, whichever ones the board is in: English in a Kinyarwanda game, or Kinyarwanda in an English one. The CPU looks the word up in every pack, and the clue box shows how it will be understood. A word with several meanings, like LEER, gets a menu to choose from. The CPU gives its own clues only in the languages in play.

Words spelled alike with different meanings are part of the fun. GIFT is a present in English and poison in German, so a clue can play on either; the CPUs see both too. Expect about one a board, fewer in some mixes.

**English meanings**, above the board, shows what each word and clue means, with unrelated meanings parted by a slash.

There is no limit on how many you mix. The CPU's list of possible clues stays at 9,000 words however many languages share it, so a turn took 0.2 to 0.4 seconds with 1 language and with 300. Dealing takes longer as you add more: under a second with 40.

Menus are translated too, in 18 languages. They follow the words where they can; otherwise they stay in the browser's language or English. In an online game everyone shares one language for the words, but each person keeps their own menus.

| Words the CPU knows | Languages | CPU guessers find, of the words asked for |
| --- | --- | --- |
| 2,000 or more | 70 | 2.02 of 2.40 per clue |
| 500 to 1,999 | 307 | 1.80 of 2.09 |
| 150 to 499 | 1,320 | 1.64 of 1.91 |
| 60 to 149 | 1,446 | 1.44 of 1.70 |

(`npm run check-languages` plays a CPU game in every one and prints this. `node tools/check-languages.js 5 eng+spa+afr` tries a mix.)

Each pack in `public/data/lang` links words to the English words they translate and borrows their vectors, so all the personas work everywhere. That has limits:

- The CPU knows a word only through its translations. It misses puns, idioms and local culture, and some links are wrong. No native speakers have checked the packs, or the menus, which were machine-translated.
- Small languages have basic vocabulary only, so games there repeat words and clues are simple.
- Where the best source is a linguist's word list, words are in its spelling, often phonetic and without tone marks. The language list says so. Some of these lists are old, and some languages no longer have speakers.
- The rule against clues that are forms of a board word is a guess based on shared letters and meaning.

The rest of the world's 7,000 or so languages are missing because I found no open word list for them with at least 60 usable words.

To rebuild the packs, download these into one folder, then run `python3 tools/build_languages.py FOLDER` (about 2 minutes):

- `cn_tr.tsv`: the two term columns of every `/r/Synonym` row between English and another language in [ConceptNet 5.7 assertions](https://s3.amazonaws.com/conceptnet/downloads/2019/edges/conceptnet-assertions-5.7.0.csv.gz)
- `sw.zip`: [PanLex Swadesh lists](https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/panlex_swadesh.zip)
- `src/NAME.forms.csv`, `.languages.csv` and `.parameters.csv`: the `cldf` files of the [Lexibank](https://github.com/lexibank) datasets listed under Credits
- `wn.zip`: as below; `bad/`: the unpacked [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) lists
- `py/`: `pip install --target py wordfreq python-iso639 opencc-python-reimplemented`

### Names, brands and slang

When you give a clue, it can be nearly any word: POIROT, SUPERSOAKER and YEET, or ПУАРО and ピカチュウ. The lookup in `public/data/find` holds 5.9 million spellings, about 1.1 million of them English. A word with no plain translation is stored as what it brings to mind (POIROT: detective, belgian, mustache…), and the page shows that after a `≈`. Such a word is allowed even if one of those words is on the board. The browser only fetches the one small file its clue is in. How many words a language has varies a lot: about 275 have 1,000 or more on top of their pack, and many small ones have only a few.

`tools/extra-words.txt` is a short list written by hand, and beats everything else. Add a line there for a word that is missing or misunderstood.

To rebuild, run `tools/build_more.sh FOLDER` (about an hour; it downloads its own sources), then `node --max-old-space-size=9000 tools/build_finder.js FOLDER/more/more.tsv` (about a minute). After editing only `extra-words.txt`, the last two Python steps of the script are enough: `english.py`, then `last.py`.

To translate the menus into another language, run `node tools/menu-text.js` for the English text, add `public/i18n/CODE.json`, and list it in `MENUS` in `public/js/i18n.js`. The tests check that nothing is missing.

## How the CPU thinks

`public/data` holds vectors for 36,000 words, in two halves: ConceptNet Numberbatch and GloVe. Related words have a high dot product.

Vectors know what is alike, which is not quite what people think of: they put SEA near OCEAN, where a person says FISH. So `public/data/links.bin` adds 123,000 links that came from people: hints players gave each other in the word-guessing game Verbosity, facts volunteers wrote down for Open Mind Common Sense, and the parts of compounds like ICE CREAM. Two words that share the same links count as linked too.

To test this, `tools/check-people.js` leaves out some of the players' hints, then shows them to the CPU guessers with 25 board words each. They pick the word the person meant first 59% of the time, up from 50% without links (586 hints; chance is 4%). That measures single hints, not whole games with people.

- **Spymaster** (`chooseClue`): scores about 9,000 clue words. For each it estimates the chance that a teammate picks each card, then the expected gain of asking for 1, 2, 3… words, minus the cost of hitting a bystander, a rival or the assassin. It never gives a clue that shares a root with a face-up word.
- **Guesser** (`chooseGuess`): ranks cards by closeness to the clue, with small adjustments for unfinished earlier clues and for the rivals' clues. It gets only `publicView(game)`, which has no hidden colours, so it cannot cheat.

### Personas

There are 18, from Professor and Sailor to Kid and Literalist, all in `public/js/personas.js`; **How to play** in the game describes each one. Each CPU seat gets a different one unless you choose. They differ in:

- **Source mix:** ConceptNet links words by meaning, GloVe by what appears together in text. Each persona blends them differently.
- **Interests:** links that run through a persona's topics look stronger to it, and it favours clues from its own world.
- **Private associations:** repeatable noise on uncertain links, new for each seat and game. Strong similarities are left alone, so obvious clues still work, but how readily a link comes to mind varies a little.
- **Vocabulary and risk.**

Suggestions for a human spymaster allow for the CPU guesser's interests, but not its private associations.

The risk shown on a suggestion is the chance that a CPU guesser picks a wrong card. `npm run eval` checks it against played-out clues.

`npm run eval` also plays every persona against the others. At 51 games each (918 games), clues were read exactly as intended 70% (Film Buff) to 87% (Cook) of the time, with the assassin hit in 0% to 14% of games. With no personas, CPUs read each other almost perfectly. None of this has been measured with real people. `node tools/evaluate.js 50 coach` runs one spymaster, and `node tools/evaluate.js 1 risk` runs only the risk check.

To add a persona, add an entry to `personas.js` an icon with the same id to `emblems.js`, and a portrait to `tools/art/agents.py`.

## Layout

- `public/js/game.js`: rules
- `public/js/model.js`: word vectors and clue legality
- `public/js/links.js`: what people connect
- `public/js/finder.js`: looks a clue up in every language
- `public/js/cpu.js`: the CPU player; tuning constants are at the top
- `public/js/personas.js`: the personas
- `public/js/emblems.js`: icons and portraits
- `public/js/room.js`: online games: syncing, encryption, checking what arrives
- `public/js/mqtt.js`: a small MQTT client
- `public/js/i18n.js`: menu translations
- `public/js/app.js`: interface
- `tools/build_model.py`: rebuilds `public/data` (Python 3 with numpy)
- `tools/build_languages.py`: rebuilds `public/data/lang`
- `tools/build_finder.js`, `tools/build_links.py`: rebuild `public/data/find` and `links.bin`
- `tools/art/agents.py`: draws the agents in `public/art` and the CPU players in `public/js/portraits.js`; `python3 tools/art/agents.py FOLDER` writes them all as `.svg` files to open in Inkscape
- `tools/build_more.sh`, `tools/more/`: collect names, brands and slang for `public/data/find`; `tools/extra-words.txt` is the hand-written part
- `tools/board-words.txt`: the board words; rebuild after editing

To rebuild the data, download these into one folder, then run `python3 tools/build_model.py FOLDER`:

- `nb.gz`: https://conceptnet.s3.amazonaws.com/downloads/2019/numberbatch/numberbatch-en-19.08.txt.gz
- `glove.gz`: https://github.com/piskvorky/gensim-data/releases/download/glove-wiki-gigaword-300/glove-wiki-gigaword-300.gz
- `wn.zip`: https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip
- `bad.txt`: https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en

For `links.bin`, put the ConceptNet 5.7 file named under Languages in the folder and run `python3 tools/build_links.py FOLDER` (a few minutes the first time).

## Credits

`public/data` is derived from [ConceptNet Numberbatch](https://github.com/commonsense/conceptnet-numberbatch) (CC BY-SA 4.0, so the derived data carries the same licence) and [GloVe](https://nlp.stanford.edu/projects/glove/) (PDDL). Clue candidates are filtered with WordNet. The names, brands and slang in `public/data/find` also draw on [Wiktionary](https://www.wiktionary.org/) through [kaikki.org](https://kaikki.org/) and article titles from [Wikipedia](https://www.wikipedia.org/) (both CC BY-SA 4.0), Google News word2vec, GloVe Twitter and [fastText](https://fasttext.cc/) (CC BY-SA 3.0). The links come from ConceptNet 5.7, which includes [Open Mind Common Sense](https://github.com/commonsense/omcs) and Verbosity, by Luis von Ahn's group at Carnegie Mellon.

The fonts in `public/fonts` are under the SIL Open Font License.

`public/data/lang` and `public/data/find` are derived from [ConceptNet 5](https://conceptnet.io) (CC BY-SA 4.0), whose translations come largely from Wiktionary; the [PanLex](https://panlex.org) Swadesh corpus (CC0); [wordfreq](https://github.com/rspeer/wordfreq) (CC BY-SA 4.0); and these [Lexibank](https://github.com/lexibank) datasets (CC BY 4.0), each citing its original authors: [abvd](https://github.com/lexibank/abvd), [bantubvd](https://github.com/lexibank/bantubvd), [birchallchapacuran](https://github.com/lexibank/birchallchapacuran), [bodtkhobwa](https://github.com/lexibank/bodtkhobwa), [bowernpny](https://github.com/lexibank/bowernpny), [carvalhopurus](https://github.com/lexibank/carvalhopurus), [castroyi](https://github.com/lexibank/castroyi), [chaconarawakan](https://github.com/lexibank/chaconarawakan), [clarkkimmun](https://github.com/lexibank/clarkkimmun), [diacl](https://github.com/lexibank/diacl), [dravlex](https://github.com/lexibank/dravlex), [dunnaslian](https://github.com/lexibank/dunnaslian), [galuciotupi](https://github.com/lexibank/galuciotupi), [gerarditupi](https://github.com/lexibank/gerarditupi), [hantganbangime](https://github.com/lexibank/hantganbangime), [hubercolumbian](https://github.com/lexibank/hubercolumbian), [ids](https://github.com/lexibank/ids), [iecor](https://github.com/lexibank/iecor), [johanssonsoundsymbolic](https://github.com/lexibank/johanssonsoundsymbolic), [liusinitic](https://github.com/lexibank/liusinitic), [mannburmish](https://github.com/lexibank/mannburmish), [marrisonnaga](https://github.com/lexibank/marrisonnaga), [mcelhanonhuon](https://github.com/lexibank/mcelhanonhuon), [naganorgyalrongic](https://github.com/lexibank/naganorgyalrongic), [northeuralex](https://github.com/lexibank/northeuralex), [peirosaustroasiatic](https://github.com/lexibank/peirosaustroasiatic), [polyglottaafricana](https://github.com/lexibank/polyglottaafricana), [robinsonap](https://github.com/lexibank/robinsonap), [sagartst](https://github.com/lexibank/sagartst), [savelyevturkic](https://github.com/lexibank/savelyevturkic), [sidwellvietic](https://github.com/lexibank/sidwellvietic), [simsrma](https://github.com/lexibank/simsrma), [smithborneo](https://github.com/lexibank/smithborneo), [starostinhmongmien](https://github.com/lexibank/starostinhmongmien), [starostinkaren](https://github.com/lexibank/starostinkaren), [suntb](https://github.com/lexibank/suntb), [tls](https://github.com/lexibank/tls), [transnewguineaorg](https://github.com/lexibank/transnewguineaorg), [tryonsolomon](https://github.com/lexibank/tryonsolomon), [utoaztecan](https://github.com/lexibank/utoaztecan), [walworthpolynesian](https://github.com/lexibank/walworthpolynesian), [wichmannmixezoquean](https://github.com/lexibank/wichmannmixezoquean), [wold](https://github.com/lexibank/wold), [zgraggenmadang](https://github.com/lexibank/zgraggenmadang). The packs were changed from the sources (reduced, cleaned and linked to English) and carry CC BY-SA 4.0.

This is an unofficial fan project, not affiliated with the makers of Codenames. The board words are an original list.

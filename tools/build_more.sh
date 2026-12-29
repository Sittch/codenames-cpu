#!/bin/bash
# Collects names, brands, slang and inflected words for every language into FOLDER/more/more.tsv,
# for tools/build_finder.js.   tools/build_more.sh FOLDER
# FOLDER holds dl/ (the downloads for build_model.py) and lang/ (those for build_languages.py, after
# running it). Needs gcc, 15 GB of memory, 40 GB of disk, about an hour, and numpy and orjson.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); export REPO=$(dirname "$here")
mkdir -p "$1/more"; cd "$1/more"
get() { [ -s "$1" ] || curl -fL -C - -o "$1" "$2"; }
gensim=https://github.com/piskvorky/gensim-data/releases/download
get nbm.gz https://conceptnet.s3.amazonaws.com/downloads/2019/numberbatch/numberbatch-19.08.txt.gz
get gn.gz $gensim/word2vec-google-news-300/word2vec-google-news-300.gz
get tw.gz $gensim/glove-twitter-100/glove-twitter-100.gz
get ft.gz $gensim/fasttext-wiki-news-subwords-300/fasttext-wiki-news-subwords-300.gz
get page.sql.gz https://dumps.wikimedia.org/enwiki/latest/enwiki-latest-page.sql.gz
get ll.sql.gz https://dumps.wikimedia.org/enwiki/latest/enwiki-latest-langlinks.sql.gz
get wikt.jsonl.gz https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz

gcc -O3 -o conv "$here/more/conv.c" -lm; gcc -O3 -o sql "$here/more/sql.c"
zcat nbm.gz | ./conv 300 nbm 1; zcat tw.gz | ./conv 100 tw 0; zcat ft.gz | ./conv 300 ft 0
zcat ../dl/nb.gz | ./conv 300 nben 0; zcat ../dl/glove.gz | ./conv 300 glove 0
python3 "$here/more/gn.py"
zcat ll.sql.gz | ./sql 3 > ll.tsv
zcat page.sql.gz | ./sql 4 | awk -F'\t' '$2 == 0 { print $1 "\t" $3 "\t" $4 }' > page.tsv
python3 "$here/more/wx.py"
for n in 0 1 2 3; do python3 "$here/more/run_en.py" $n; done   # what English words bring to mind
for n in 0 1 2 3; do python3 "$here/more/run_fo.py" $n; done   # the same for other languages
python3 "$here/more/english.py"
rm -rf byiso out; python3 "$here/more/part.py" wikt; python3 "$here/more/part.py" ll
cat fo?.tsv | awk -F'\t' '{ split($1, a, "-"); c = $1 == "srp-Cyrl" ? "hbs" : a[1]; print > ("byiso/" c ".f") }'
python3 "$here/more/merge.py"
python3 "$here/more/last.py"

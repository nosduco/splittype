# Content data

`words.txt` is `google-10000-english-usa-no-swears.txt` from
https://github.com/first20hours/google-10000-english (downloaded 2026-12-12).

123 words are taken out (2026-12-21): sexual words, drug names from spam, and politics (parties, elections,
office holders, politicians, terrorism and similar issues). 1828 more are taken out because they are not English words in
lowercase: names, places, brands, abbreviations and scraps of code or other languages. They were found by checking the list
against the US English dictionary Firefox ships, then the two and three letter words by hand. The rest is unchanged and in
the same order.

Terms (from the repo's LICENSE.md): data derived from the Google Web Trillion Word Corpus
(Brants and Franz, distributed by the Linguistic Data Consortium), subsets by Peter Norvig,
cleanup by Josh Kaufman. Educational and personal/research use is permitted. Not for
commercial use without a license from the LDC.

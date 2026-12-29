"""English words to leave out of the game, shared by the two build scripts."""
# Function words and vague words are useless as clues however they score.
VAGUE = set("""the and for with that this from have has had was were are been being will would could should
can may might must shall not but than then there here when where what which who whom whose why how all any
each every some such only own same too very just also ever never often once again more most much many few
less least other another both either neither one two three four five six seven eight nine ten into onto over
under above below after before between during about against because while until through out off down up
get got give go goes make do does did done be is am it its he she they we you me him her them us his our
thing something anything nothing someone anyone everyone everything way lot kind sort bit let put set
take see say said come use used even still well like etc per via yes no ok""".split())
# Senses LDNOOBW misses or that make for an unpleasant party game.
AVOID = set("""rape rapist nazi nazism negro genocide suicide molest incest lynch holocaust slave slavery
pedophile murder hooker whore prostitute prostitution penis vagina semen sperm erotic porn pornography sex
sexual sexy intercourse nude naked cripple retard retarded midget gypsy oriental savage terrorist terrorism
abortion torture massacre feces urine rectum breast buttocks genital masturbation orgasm condom""".split())

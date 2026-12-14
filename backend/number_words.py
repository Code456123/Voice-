"""Small deterministic parser for common Hindi numbers spoken in Latin script."""

import re


_NUMBER_WORDS = {
    "zero": 0,
    "shunya": 0,
    "ek": 1,
    "aik": 1,
    "one": 1,
    "do": 2,
    "two": 2,
    "teen": 3,
    "tin": 3,
    "three": 3,
    "char": 4,
    "chaar": 4,
    "four": 4,
    "paanch": 5,
    "panch": 5,
    "five": 5,
    "chhah": 6,
    "chhe": 6,
    "six": 6,
    "saat": 7,
    "seven": 7,
    "aath": 8,
    "eight": 8,
    "nau": 9,
    "nine": 9,
    "das": 10,
    "ten": 10,
    "bees": 20,
    "bis": 20,
    "tees": 30,
    "tis": 30,
    "chalis": 40,
    "chaalis": 40,
    "pachas": 50,
    "pachaas": 50,
    "saath": 60,
    "sattar": 70,
    "assi": 80,
    "nabbe": 90,
    "sau": 100,
    "hazaar": 1000,
    "hazar": 1000,
    "doshe": 200,
    "dedh": 150,
    "dhai": 250,
    "hundred": 100,
    "thousand": 1000,
    "lakh": 100000,
    "lakhs": 100000,
    "शून्य": 0,
    "एक": 1,
    "दो": 2,
    "तीन": 3,
    "चार": 4,
    "पाँच": 5,
    "पांच": 5,
    "छह": 6,
    "छः": 6,
    "सात": 7,
    "आठ": 8,
    "नौ": 9,
    "दस": 10,
    "बीस": 20,
    "तीस": 30,
    "चालीस": 40,
    "पचास": 50,
    "साठ": 60,
    "सत्तर": 70,
    "अस्सी": 80,
    "नब्बे": 90,
    "सौ": 100,
    "हज़ार": 1000,
    "हजार": 1000,
    "डेढ़": 150,
    "ढाई": 250,
    "लाख": 100000,
    "लाखों": 100000,
}
_NUMBER_TOKEN_PATTERN = re.compile(
    r"(?<!\w)(?:"
    + "|".join(sorted(_NUMBER_WORDS, key=len, reverse=True))
    + r")(?:[\s-]+(?:"
    + "|".join(sorted(_NUMBER_WORDS, key=len, reverse=True))
    + r"))*(?!\w)",
    re.IGNORECASE,
)


def parse_number_words(text: str) -> int | None:
    """Parse a complete number phrase, such as 'paanch sau pachas'."""
    tokens = text.casefold().replace("-", " ").split()
    if not tokens or any(token not in _NUMBER_WORDS for token in tokens):
        return None

    total = 0
    current = 0
    index = 0
    while index < len(tokens):
        token = tokens[index]
        value = _NUMBER_WORDS[token]
        if value in (1000, 100000):
            if value == 100000:
                total += (current or 1) * value
                current = 0
                index += 1
                continue
            total += (current or 1) * (10 if current in (150, 250) else 1000)
            current = 0
        elif value == 100:
            current = (current or 1) * 100
        elif value < 10 and index + 1 < len(tokens) and _NUMBER_WORDS[tokens[index + 1]] == 100:
            current += value * 100
            index += 1
        else:
            current += value
        index += 1
    total += current
    return total


def normalize_hindi_number_words(text: str) -> str:
    """Replace recognized spoken number phrases with digits in a sentence."""
    devanagari_digits = str.maketrans("०१२३४५६७८९", "0123456789")

    def replace_match(match: re.Match[str]) -> str:
        phrase = match.group(0)
        if phrase.casefold() in {"do", "दो"}:
            following_text = text[match.end():]
            if not re.match(r"\s*(?:rupaye|rupees?|रुपये|रुपया|₹)", following_text, re.IGNORECASE):
                return phrase
        parsed = parse_number_words(phrase)
        return str(parsed) if parsed is not None else match.group(0)

    return _NUMBER_TOKEN_PATTERN.sub(replace_match, text).translate(devanagari_digits)

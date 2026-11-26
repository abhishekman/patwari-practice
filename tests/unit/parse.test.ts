import { describe, expect, it } from "vitest";
import { isBlocked, parseQuestions, splitBilingual } from "@/lib/pdf/parse";
import { mergeLine, parseTesseractTsv } from "@/lib/pdf/extract";
import type { ExtractedPage } from "@/lib/pdf/extract";

const page = (n: number, texts: string[]): ExtractedPage => ({
  page: n,
  width: 595,
  lines: texts.map((text, i) => ({ column: 0, y: i * 12, text, ocr: false, unreliable: false })),
});

describe("splitBilingual", () => {
  it("splits 'English (हिन्दी)'", () => expect(splitBilingual("Uttar Pradesh (उत्तर प्रदेश)")).toEqual({ en: "Uttar Pradesh", hi: "उत्तर प्रदेश" }));
  it("splits 'English / हिन्दी'", () => expect(splitBilingual("Every month / प्रत्येक महीने")).toEqual({ en: "Every month", hi: "प्रत्येक महीने" }));
  it("treats numbers as both languages", () => expect(splitBilingual("382")).toEqual({ en: "382", hi: "382" }));
  it("keeps Hindi-only options", () => expect(splitBilingual("आई")).toEqual({ en: null, hi: "आई" }));
  it("handles a doubled separator", () => expect(splitBilingual("False / / गलत")).toEqual({ en: "False", hi: "गलत" }));
});

describe("parseQuestions", () => {
  it("parses the 'Q1.' bilingual layout with separate explanations", () => {
    const [q] = parseQuestions([
      page(2, [
        "Q1. In India, the state with the",
        "highest density of population is:",
        "भारत में सर्वाधिक जनसंख्या घनत्व वाला राज्य",
        "कौन-सा है?",
        "A) Uttar Pradesh (उत्तर प्रदेश)",
        "B) Bihar (बिहार)",
        "C) West Bengal (पश्चिम बंगाल)",
        "D) Haryana (हरियाणा)",
        "Correct Answer: B) Bihar (बिहार)",
        "Explanation (English): According to",
        "Census 2011, Bihar had the highest density.",
        "व्याख्या (Hindi): जनगणना 2011 के अनुसार बिहार",
        "1",
      ]),
    ]);
    expect(q.textEn).toBe("In India, the state with the highest density of population is:");
    expect(q.textHi).toBe("भारत में सर्वाधिक जनसंख्या घनत्व वाला राज्य कौन-सा है?");
    expect(q.options.map((o) => o.textEn)).toEqual(["Uttar Pradesh", "Bihar", "West Bengal", "Haryana"]);
    expect(q.correctOption).toBe("B");
    expect(q.explanationEn).toContain("Census 2011");
    expect(q.explanationHi).toContain("जनगणना");
    expect(q.flags).toEqual([]);
    expect(q.confidence).toBe(1);
  });

  it("never invents an answer the source disputes", () => {
    const [q] = parseQuestions([
      page(2, ["Q2. Sex ratio question?", "प्रश्न पाठ?", "A) Five", "B) Four", "C) Three", "D) Two", "Website answer: B — Incorrect", "question/options", "Explanation (English): None of the options is correct."]),
    ]);
    expect(q.correctOption).toBeNull();
    expect(q.flags).toContain("source_answer_disputed");
  });

  it("parses Hindi-only 'प्रश्न' questions with (क) options", () => {
    const [q] = parseQuestions([page(2400, ["प्रश्न 423. 'लिखाई' शब्द में कौन-सा प्रत्यय है?", "(क) आई", "(ख) ता", "(ग) पन", "(घ) त्व", "उत्तर: (क) आई", "व्याख्या: लिख + आई = लिखाई।"])]);
    expect(q.textEn).toBeNull();
    expect(q.textHi).toContain("प्रत्यय");
    expect(q.correctOption).toBe("A");
    expect(q.options).toHaveLength(4);
    expect(q.explanationHi).toBe("लिख + आई = लिखाई।");
  });

  it("captures a topic title before 'English:' / 'हिन्दी:' blocks and keeps worked steps on separate lines", () => {
    const [q] = parseQuestions([
      page(1892, ["Q442. Correct Average / सही औसत", "English: The average is 120. Find", "the correct average.", "हिन्दी: औसत 120 है।", "A) 122", "B) 120", "C) 125", "D) 121", "Correct Answer: C) 125", "Explanation (English):", "Difference:", "= 33 − 13 = 20", "Correct average = 120 + 5"]),
    ]);
    expect(q.topicLabel).toBe("Correct Average / सही औसत");
    expect(q.textEn).toBe("The average is 120. Find the correct average.");
    expect(q.explanationEn).toBe("Difference:\n= 33 − 13 = 20\nCorrect average = 120 + 5");
  });

  it("does not treat numbered explanation lines as new questions", () => {
    const qs = parseQuestions([page(5, ["712. Which prize?", "A) X", "B) Y", "C) Z", "D) W", "Answer: (B) Y", "Explanation: Reasons:", "1. First reason", "2. Second reason", "713. Next question?", "(A) 1", "(B) 2", "(C) 3", "(D) 4", "Answer: (A) 1"])]);
    expect(qs).toHaveLength(2);
    expect(qs[0].explanationEn).toContain("2. Second reason");
    expect(qs[1].sourceNumber).toBe("713");
  });

  it("flags a missing answer and incomplete options", () => {
    const [q] = parseQuestions([page(9, ["Q9. Incomplete?", "A) one", "B) two", "C) three"]), page(10, ["Q10. Next?", "A) a", "B) b", "C) c", "D) d", "Answer: A"])]);
    expect(q.flags).toEqual(expect.arrayContaining(["missing_answer", "option_count"]));
  });

  it("gives identical questions the same content hash", () => {
    const lines = ["Q1. Same question?", "A) a", "B) b", "C) c", "D) d", "Answer: A"];
    const [a] = parseQuestions([page(1, lines)]);
    const [b] = parseQuestions([page(50, lines.map((l) => l.replace("Q1.", "Q77.")))]);
    expect(a.contentHash).toBe(b.contentHash);
  });
});

describe("parseQuestions: layouts found in the full question bank", () => {
  const opts = ["A. One / एक", "B. Two / दो", "C. Three / तीन", "D. Four / चार"];

  it("keeps a repeated 'प्रश्न 1154.' Hindi stem inside the same question", () => {
    const qs = parseQuestions([
      page(299, [
        "Q1154. Which of the following",
        "temples is situated at the highest altitude?",
        "प्रश्न 1154. निम्नलिखित में से कौन-सा मंदिर",
        "सबसे अधिक ऊँचाई पर स्थित है?",
        ...opts,
        "Correct Answer: D. Four / चार",
        "Explanation (English): Because.",
      ]),
    ]);
    expect(qs).toHaveLength(1);
    expect(qs[0].textHi).toBe("निम्नलिखित में से कौन-सा मंदिर सबसे अधिक ऊँचाई पर स्थित है?");
    expect(qs[0].options).toHaveLength(4);
    expect(qs[0].correctOption).toBe("D");
  });

  it("strips an OCR-garbled number prefix ('परत 1151.') from the Hindi stem", () => {
    const [q] = parseQuestions([
      page(298, ["Q1151. Where is Trilokinath", "Temple located?", "परत 1151. त्रिलोकीनाथ मंदिर कहाँ स्थित है?", ...opts, "Correct Answer: A. One / एक"]),
    ]);
    expect(q.textHi).toBe("त्रिलोकीनाथ मंदिर कहाँ स्थित है?");
  });

  it("does not read a wrapped 'A.D.' as option A", () => {
    const [q] = parseQuestions([
      page(410, ["Q2. The Chamba state was founded by Meru Varman in 550", "A.D. with its capital as?", "550 ईस्वी में राजधानी क्या थी?", ...opts, "Correct Answer: D. Four / चार"]),
    ]);
    expect(q.textEn).toContain("550 A.D. with its capital as?");
    expect(q.options.map((o) => o.textEn)).toEqual(["One", "Two", "Three", "Four"]);
    expect(q.flags).not.toContain("single_language");
  });

  it("still reads 'B. C. R. Das …' as option B", () => {
    const [q] = parseQuestions([
      page(601, ["263. Who founded the Swaraj Party?", "A. Gandhi and Patel / गांधी और पटेल", "B. C. R. Das and Motilal Nehru / सी. आर. दास और मोतीलाल नेहरू", "C. Tilak / तिलक", "D. Bose / बोस", "Answer: B. C. R. Das"]),
    ]);
    expect(q.options.map((o) => o.textEn)).toEqual(["Gandhi and Patel", "C. R. Das and Motilal Nehru", "Tilak", "Bose"]);
    expect(q.correctOption).toBe("B");
  });

  it("splits options printed on one line ('(क) … (ख) … (ग)') and skips range headings", () => {
    const qs = parseQuestions([
      page(2406, [
        "हिंदी व्याकरण – बहुविकल्पीय प्रश्न",
        "प्रश्न 251 से 300",
        "प्रश्न 251. 'ईमानदारी' किस प्रकार की संज्ञा है?",
        "(क) व्यक्तिवाचक (ख) जातिवाचक (ग)",
        "भाववाचक (घ) समूहवाचक",
        "उत्तर: (ग) भाववाचक",
      ]),
    ]);
    expect(qs).toHaveLength(1);
    expect(qs[0].sourceNumber).toBe("251");
    expect(qs[0].options.map((o) => o.textHi)).toEqual(["व्यक्तिवाचक", "जातिवाचक", "भाववाचक", "समूहवाचक"]);
    expect(qs[0].correctOption).toBe("C");
  });

  it("flags figure-based questions as diagrams so they can't be auto-approved", () => {
    const [q] = parseQuestions([
      page(2362, ["Q.715. Choose the figure that completes the pattern.", "उस आकृति को चुनिए जो पैटर्न पूरा करे।", "(A) Figure 1 / आकृति 1", "(B) Figure 2 / आकृति 2", "(C) Figure 3 / आकृति 3", "(D) Figure 4 / आकृति 4", "Correct Answer: (C) Figure 3"]),
    ]);
    expect(q.flags).toContain("diagram");
    expect(isBlocked(q.flags)).toBe(true);
  });

  it("does not start a question at a year wrapped onto its own line", () => {
    const qs = parseQuestions([
      page(412, [
        "Q10. When did Himachal become a Union Territory?",
        ...opts,
        "Correct Answer: A. One / एक",
        "Explanation (English): Himachal Pradesh",
        "became a Union Territory on 1 November",
        "1956. Its Legislative Assembly was",
        "abolished during this transition.",
        "Himachal Pradesh Government+1",
        "Q11. Next question?",
        ...opts,
        "Correct Answer: B. Two / दो",
      ]),
    ]);
    expect(qs.map((q) => q.sourceNumber)).toEqual(["10", "11"]);
    expect(qs[0].explanationEn).toContain("1956. Its Legislative Assembly was abolished");
    expect(qs[0].explanationEn).not.toContain("+1");
  });

  it("accepts a year wrapped inside the stem ('1857) was…') of a bare-numbered question", () => {
    const qs = parseQuestions([
      page(646, [
        "420. First question?",
        ...opts,
        "Answer: (A) One",
        "Explanation: x.",
        "421. Who said, “This (the Revolt of",
        "1857) was an eruption of social volcano”?",
        ...opts,
        "Answer: (B) Two",
      ]),
    ]);
    expect(qs.map((q) => q.sourceNumber)).toEqual(["420", "421"]);
    expect(qs[1].textEn).toContain("1857) was an eruption");
  });

  it("allows bare numbering to jump between sections (10 → 401)", () => {
    const qs = parseQuestions([
      page(641, ["10. Q ten?", ...opts, "Answer: (A) One", "व्याख्या।", "401. Q four hundred one?", ...opts, "Answer: (C) Three"]),
    ]);
    expect(qs.map((q) => q.sourceNumber)).toEqual(["10", "401"]);
  });

  it("does not take 'उत्तर-पश्चिमी' (north-western) as an answer line", () => {
    const qs = parseQuestions([
      page(482, [
        "216. Previous?",
        ...opts,
        "Answer: (B) Two",
        "Explanation: x.",
        "217. Which phenomenon brings winter rain?",
        "उत्तर-पश्चिमी भारत में शीतकालीन वर्षा किससे होती है?",
        ...opts,
        "Answer: (B) Two",
      ]),
    ]);
    expect(qs.map((q) => q.sourceNumber)).toEqual(["216", "217"]);
    expect(qs[1].textHi).toContain("उत्तर-पश्चिमी");
  });

  it("holds 'Source answer' / 'Likely Answer' / 'Website-option answer' for review and never borrows the next answer", () => {
    for (const label of ["Source answer: (B) Two", "Likely Answer: B. Two", "Website-option answer: C. Three", "ExamVeda Answer: D", "Correct Answer (ExamVeda): (D) Four"]) {
      const qs = parseQuestions([
        page(662, ["479. Doubtful?", ...opts, label, "Explanation: ExamVeda says B.", "480. Next?", ...opts, "Answer: (A) One"]),
      ]);
      expect(qs.map((q) => q.sourceNumber)).toEqual(["479", "480"]);
      expect(qs[0].correctOption).toBeNull();
      expect(qs[0].flags).toContain("source_answer_disputed");
      expect(qs[0].options[3].textEn).toBe("Four");
      expect(qs[1].correctOption).toBe("A");
    }
  });
});

describe("Hindi OCR merge", () => {
  it("replaces garbled Devanagari runs with OCR words in the same box and keeps Latin/digits", () => {
    const words = [
      { x0: 10, x1: 30, y0: 0, y1: 10, text: "B)" },
      { x0: 32, x1: 60, y0: 0, y1: 10, text: "Bihar" },
      { x0: 62, x1: 100, y0: 0, y1: 10, text: "(धिहार)" },
    ];
    const ocr = [
      { x0: 11, x1: 29, y0: 0, y1: 10, text: "8)" },
      { x0: 63, x1: 99, y0: 0, y1: 10, text: "(बिहार)" },
    ];
    expect(mergeLine(words, ocr)).toEqual({ text: "B) Bihar (बिहार)", ocr: true, unreliable: false });
  });

  it("keeps numbers ending a Hindi sentence ('1992।') from the text layer instead of OCR", () => {
    const words = [
      { x0: 10, x1: 50, y0: 0, y1: 10, text: "अधिनयिम," },
      { x0: 52, x1: 80, y0: 0, y1: 10, text: "1992।" },
    ];
    const ocr = [
      { x0: 11, x1: 49, y0: 0, y1: 10, text: "अधिनियम," },
      { x0: 53, x1: 79, y0: 0, y1: 10, text: "992|" },
    ];
    expect(mergeLine(words, ocr)).toEqual({ text: "अधिनियम, 1992।", ocr: true, unreliable: false });
    // a formula line whose only Devanagari is the danda is not "unreliable"
    expect(mergeLine([{ x0: 0, x1: 90, y0: 0, y1: 10, text: "455।" }], [])).toEqual({ text: "455।", ocr: false, unreliable: false });
  });

  it("parses Tesseract TSV word rows into points", () => {
    const tsv = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n5\t1\t1\t1\t1\t1\t300\t600\t150\t60\t91\tबिहार";
    const [w] = parseTesseractTsv(tsv);
    expect(w.text).toBe("बिहार");
    expect(w.x0).toBeCloseTo(72);
    expect(w.y1).toBeCloseTo(158.4);
  });
});

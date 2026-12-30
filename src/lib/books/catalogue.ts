/**
 * The reading catalogue.
 *
 * Curated rather than crawled: works chosen for their standing in English and
 * world literature, each verified to parse into an outline a listener can
 * navigate. Works in translation belong here on the strength of the English
 * text -- the Odyssey is Greek, but an English Odyssey is what a reader here
 * can use.
 *
 * Everything is public domain, from Project Gutenberg. A book is fetched once,
 * when someone first opens it, and then kept; Gutenberg asks not to be crawled.
 *
 * To add a title: put it in CANDIDATE_BOOKS, run
 * `node scripts/verify-catalogue.mjs`, and keep it only if it passes. A book
 * whose edition defeats the parser is left out rather than shipped broken,
 * because a blind reader cannot see that the navigation is wrong -- they would
 * simply find themselves lost in it.
 */

export interface CatalogueEntry {
  gutenbergId: number;
  title: string;
  author: string;
  /** One line on why it is here, read aloud when browsing. */
  note: string;
  /** The same line in Korean. */
  noteKo: string;
}

export const CANDIDATE_BOOKS: CatalogueEntry[] = [
  { gutenbergId: 1727, title: 'The Odyssey', author: 'Homer', note: 'The founding adventure of Western literature, in Samuel Butler’s prose.', noteKo: '서양 문학의 출발점이 된 모험담. 새뮤얼 버틀러의 산문 번역.' },
  { gutenbergId: 6130, title: 'The Iliad', author: 'Homer', note: 'The war poem standing behind almost all European epic.', noteKo: '거의 모든 유럽 서사시의 뿌리가 된 전쟁 서사시.' },
  { gutenbergId: 1342, title: 'Pride and Prejudice', author: 'Jane Austen', note: 'The most widely read English novel of manners.', noteKo: '가장 널리 읽히는 영국 풍속 소설.' },
  { gutenbergId: 158, title: 'Emma', author: 'Jane Austen', note: 'Austen’s most intricate comedy of misreading.', noteKo: '오해와 착각을 다룬 오스틴의 가장 정교한 희극.' },
  { gutenbergId: 161, title: 'Sense and Sensibility', author: 'Jane Austen', note: 'Austen’s first published novel.', noteKo: '오스틴이 처음 출간한 소설.' },
  { gutenbergId: 84, title: 'Frankenstein', author: 'Mary Shelley', note: 'The first modern science fiction novel.', noteKo: '최초의 현대 공상과학 소설.' },
  { gutenbergId: 11, title: 'Alice’s Adventures in Wonderland', author: 'Lewis Carroll', note: 'The book that made nonsense a literary form.', noteKo: '난센스를 하나의 문학 형식으로 만든 책.' },
  { gutenbergId: 2701, title: 'Moby-Dick', author: 'Herman Melville', note: 'The great American novel of obsession.', noteKo: '집착을 그린 위대한 미국 소설.' },
  { gutenbergId: 1661, title: 'The Adventures of Sherlock Holmes', author: 'Arthur Conan Doyle', note: 'The stories that shaped detective fiction.', noteKo: '탐정 소설의 틀을 만든 이야기들.' },
  { gutenbergId: 98, title: 'A Tale of Two Cities', author: 'Charles Dickens', note: 'Dickens on revolution, and among the best-selling novels ever written.', noteKo: '혁명을 다룬 디킨스의 소설이자 역사상 가장 많이 팔린 소설 가운데 하나.' },
  { gutenbergId: 1400, title: 'Great Expectations', author: 'Charles Dickens', note: 'Dickens’s most controlled novel of class and shame.', noteKo: '계급과 수치심을 다룬 디킨스의 가장 절제된 소설.' },
  { gutenbergId: 46, title: 'A Christmas Carol', author: 'Charles Dickens', note: 'Short, and the source of how the English-speaking world imagines Christmas.', noteKo: '짧으며, 영어권이 크리스마스를 떠올리는 방식의 원천.' },
  { gutenbergId: 345, title: 'Dracula', author: 'Bram Stoker', note: 'The novel that fixed the vampire in the modern imagination.', noteKo: '흡혈귀의 이미지를 현대에 고정시킨 소설.' },
  { gutenbergId: 174, title: 'The Picture of Dorian Gray', author: 'Oscar Wilde', note: 'Wilde’s only novel, and his argument about art and conscience.', noteKo: '와일드의 유일한 소설이자 예술과 양심에 관한 그의 논쟁.' },
  { gutenbergId: 1260, title: 'Jane Eyre', author: 'Charlotte Brontë', note: 'The first great first-person novel of a woman’s interior life.', noteKo: '한 여성의 내면을 일인칭으로 그린 최초의 위대한 소설.' },
  { gutenbergId: 768, title: 'Wuthering Heights', author: 'Emily Brontë', note: 'English fiction’s strangest love story.', noteKo: '영국 소설에서 가장 기이한 사랑 이야기.' },
  { gutenbergId: 145, title: 'Middlemarch', author: 'George Eliot', note: 'Often called the finest novel in English.', noteKo: '영어로 쓰인 가장 뛰어난 소설로 자주 꼽히는 작품.' },
  { gutenbergId: 76, title: 'Adventures of Huckleberry Finn', author: 'Mark Twain', note: 'The book from which modern American prose is usually dated.', noteKo: '현대 미국 산문의 출발점으로 흔히 여겨지는 책.' },
  { gutenbergId: 74, title: 'The Adventures of Tom Sawyer', author: 'Mark Twain', note: 'Twain’s American boyhood, and the lighter companion to Huckleberry Finn.', noteKo: '트웨인이 그린 미국의 소년 시절, 허클베리 핀의 가벼운 짝.' },
  { gutenbergId: 2554, title: 'Crime and Punishment', author: 'Fyodor Dostoevsky', note: 'The novel that put guilt at the centre of the modern psyche.', noteKo: '죄책감을 현대인의 정신 한가운데에 놓은 소설.' },
  { gutenbergId: 1399, title: 'Anna Karenina', author: 'Leo Tolstoy', note: 'Tolstoy’s novel of a society and a marriage.', noteKo: '한 사회와 한 결혼을 그린 톨스토이의 소설.' },
  { gutenbergId: 2600, title: 'War and Peace', author: 'Leo Tolstoy', note: 'The largest canvas in nineteenth-century fiction.', noteKo: '19세기 소설 가운데 가장 큰 화폭.' },
  { gutenbergId: 219, title: 'Heart of Darkness', author: 'Joseph Conrad', note: 'Short, and the century’s most argued-over book about empire.', noteKo: '짧으며, 제국을 다룬 20세기 책 가운데 가장 많은 논쟁을 부른 작품.' },
  { gutenbergId: 5200, title: 'Metamorphosis', author: 'Franz Kafka', note: 'The opening sentence of modern literature.', noteKo: '현대 문학의 첫 문장이라 불리는 작품.' },
  { gutenbergId: 2814, title: 'Dubliners', author: 'James Joyce', note: 'Fifteen stories that remade the short story.', noteKo: '단편 소설을 새로 만든 열다섯 편의 이야기.' },
  { gutenbergId: 43, title: 'The Strange Case of Dr Jekyll and Mr Hyde', author: 'Robert Louis Stevenson', note: 'Short, and a permanent addition to the language.', noteKo: '짧으며, 영어에 영원히 남은 표현이 된 작품.' },
  { gutenbergId: 120, title: 'Treasure Island', author: 'Robert Louis Stevenson', note: 'The template for every adventure story since.', noteKo: '이후 모든 모험 이야기의 본보기.' },
  { gutenbergId: 36, title: 'The War of the Worlds', author: 'H. G. Wells', note: 'The first alien invasion, and still the model.', noteKo: '최초의 외계인 침공 이야기이자 여전히 그 전형.' },
  { gutenbergId: 829, title: 'Gulliver’s Travels', author: 'Jonathan Swift', note: 'The greatest satire in English.', noteKo: '영어로 쓰인 가장 위대한 풍자.' },
  { gutenbergId: 996, title: 'Don Quixote', author: 'Miguel de Cervantes', note: 'Widely called the first modern novel, in English translation.', noteKo: '최초의 현대 소설로 널리 불리는 작품. 영어 번역.' },
  { gutenbergId: 1184, title: 'The Count of Monte Cristo', author: 'Alexandre Dumas', note: 'The great revenge novel, in English translation.', noteKo: '위대한 복수 소설. 영어 번역.' },
  { gutenbergId: 135, title: 'Les Misérables', author: 'Victor Hugo', note: 'Hugo’s panorama of poverty and mercy, in English translation.', noteKo: '가난과 자비를 그린 위고의 대작. 영어 번역.' },
  { gutenbergId: 1232, title: 'The Prince', author: 'Niccolò Machiavelli', note: 'The founding text of modern political realism.', noteKo: '현대 정치적 현실주의의 출발점이 된 책.' },
  { gutenbergId: 2680, title: 'Meditations', author: 'Marcus Aurelius', note: 'A Roman emperor’s private notes, still read as practical philosophy.', noteKo: '로마 황제의 사적인 기록, 지금도 실천 철학으로 읽힘.' },
  { gutenbergId: 1497, title: 'The Republic', author: 'Plato', note: 'The dialogue that set the agenda for Western philosophy.', noteKo: '서양 철학의 과제를 정한 대화편.' },
  { gutenbergId: 132, title: 'The Art of War', author: 'Sun Tzu', note: 'Short, ancient, and still quoted everywhere.', noteKo: '짧고 오래되었으며 지금도 어디서나 인용되는 책.' },
  { gutenbergId: 2591, title: 'Grimms’ Fairy Tales', author: 'Jacob and Wilhelm Grimm', note: 'The stories underneath most of European children’s literature.', noteKo: '유럽 아동 문학 대부분의 밑바탕이 된 이야기들.' },
  { gutenbergId: 1952, title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', note: 'Very short, and a landmark of American feminist writing.', noteKo: '매우 짧으며, 미국 페미니즘 문학의 이정표.' },
  { gutenbergId: 16328, title: 'Beowulf', author: 'Anonymous', note: 'The oldest surviving epic in English, in translation.', noteKo: '영어로 남아 있는 가장 오래된 서사시. 번역.' },
  { gutenbergId: 64317, title: 'The Great Gatsby', author: 'F. Scott Fitzgerald', note: 'The short novel often taken as the American century in miniature.', noteKo: '미국의 세기를 축소해 놓은 것으로 자주 읽히는 짧은 소설.' },
];

/**
 * Titles left out, and why. Kept so nobody re-adds them expecting them to work,
 * and so a parser improvement can be measured against them.
 *
 *   35  The Time Machine  - this edition's divisions are not separable from its
 *                           long introduction, so the outline puts more before
 *                           the book than in it.
 *   205 Walden            - the chapters run together into one twenty-hour
 *                           block, leaving nothing to navigate by.
 */
export const KNOWN_UNPARSEABLE = [35, 205] as const;

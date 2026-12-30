-- Revo schema (MySQL 8 / MariaDB).
--
-- Build spec section 6: documents belong to the uploading user only, with no
-- cross-user access of any kind.
--
-- MySQL has no row level security, so that guarantee cannot live in the
-- database the way it would in Postgres. It lives in one file instead:
-- src/lib/store/mysql-store.ts, where every statement is scoped by owner_id and
-- the store cannot be constructed without a user. That file is the one to read
-- carefully in review, and the reason ownership is denormalised onto bookmarks
-- rather than reached through a join.
--
-- utf8mb4 throughout: Korean text is the point of the product.

create table if not exists users (
  id            char(36)     not null primary key,
  -- Stored lowercased; uniqueness is on the normalised form.
  email         varchar(255) not null,
  password_hash varchar(255) not null,
  created_at    timestamp    not null default current_timestamp,
  constraint users_email_unique unique (email)
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- Sessions are opaque server-side rows rather than signed tokens, so that
-- signing out actually revokes access rather than relying on a cookie being
-- discarded.
create table if not exists sessions (
  -- SHA-256 of the cookie value, never the value itself: a leaked database
  -- backup then contains no usable session tokens.
  token_hash char(64)  not null primary key,
  user_id    char(36)  not null,
  expires_at datetime  not null,
  -- Papers need a second sign-in. This records how long that unlock lasts, on
  -- the session rather than the account, so it does not follow the user to
  -- another device or survive signing out.
  papers_unlocked_until datetime null,
  created_at timestamp not null default current_timestamp,
  constraint sessions_user_fk foreign key (user_id) references users (id) on delete cascade,
  index sessions_user_idx (user_id),
  index sessions_expiry_idx (expires_at)
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table if not exists documents (
  id             char(36)     not null primary key,
  owner_id       char(36)     not null,
  title          varchar(500) not null,
  -- Where this lives in the library. 'reading' is books and articles;
  -- 'papers' is the file cabinet, which is protected separately and is not
  -- sent for text recognition unless the owner asks.
  area           enum('reading','papers') not null default 'reading',
  -- User-named, flat. Nested folders are miserable to navigate by ear.
  folder         varchar(120) null,
  -- How it arrived, so the library can filter without needing separate places.
  source         enum('upload','photo','catalogue') not null default 'upload',
  -- Set for catalogue books: the text lives once in catalogue_books rather
  -- than being copied into every reader's row.
  catalogue_book_id int      null,
  page_count     int          not null default 0,
  -- The extracted document model: Block[] as written by the application. One
  -- column because blocks are always read and written together and are never
  -- queried across documents.
  blocks         json         not null,
  warnings       json         not null,
  -- Which providers saw this document's contents, so the interface can state it
  -- plainly (spec section 6).
  provenance     json         not null,
  -- Reading position as a Block index. Stable across sessions and devices.
  position_block int          not null default 0,
  created_at     timestamp    not null default current_timestamp,
  updated_at     timestamp    not null default current_timestamp on update current_timestamp,
  constraint documents_owner_fk foreign key (owner_id) references users (id) on delete cascade,
  index documents_owner_created_idx (owner_id, area, created_at desc),
  index documents_folder_idx (owner_id, area, folder)
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

create table if not exists bookmarks (
  id          char(36)     not null primary key,
  document_id char(36)     not null,
  -- Denormalised from the document so every query can filter on ownership
  -- without a join. One less way to write a statement that forgets to.
  owner_id    char(36)     not null,
  name        varchar(255) not null,
  block_index int          not null,
  created_at  timestamp    not null default current_timestamp,
  constraint bookmarks_document_fk foreign key (document_id) references documents (id) on delete cascade,
  constraint bookmarks_owner_fk foreign key (owner_id) references users (id) on delete cascade,
  index bookmarks_document_idx (document_id, block_index)
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- The reading catalogue
-- ---------------------------------------------------------------------------

-- Public domain books, held once for everyone rather than copied per reader.
-- War and Peace is three megabytes of text; forty books duplicated across a
-- pilot's worth of accounts is a great deal of storage for no benefit.
create table if not exists catalogue_books (
  gutenberg_id int          not null primary key,
  title        varchar(500) not null,
  author       varchar(300) not null,
  note         text         not null,
  -- Null until someone first opens it. Project Gutenberg asks not to be
  -- crawled, so a book is fetched once and then kept.
  blocks       json         null,
  page_count   int          not null default 0,
  fetched_at   timestamp    null,
  -- Which version of the Gutenberg parser produced `blocks`. A book parsed by
  -- an older version is parsed again on next open, so parser fixes reach
  -- books already fetched. See PARSER_VERSION in src/lib/books/gutenberg.ts.
  parser_version int        not null default 0,
  created_at   timestamp    not null default current_timestamp
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- The file cabinet
-- ---------------------------------------------------------------------------

-- Papers are the one place Revo keeps the file itself. A locker that throws
-- away what you put in it is not a locker: a certificate or a contract has to
-- come back out as the document it was.
--
-- Stored in the row rather than on a disk so that deleting the document really
-- deletes the file, in one statement, with nothing left behind (spec section 6).
create table if not exists paper_files (
  document_id char(36)     not null primary key,
  owner_id    char(36)     not null,
  filename    varchar(400) not null,
  mime_type   varchar(120) not null,
  byte_size   int          not null,
  content     longblob     not null,
  created_at  timestamp    not null default current_timestamp,
  constraint paper_files_document_fk foreign key (document_id) references documents (id) on delete cascade,
  constraint paper_files_owner_fk foreign key (owner_id) references users (id) on delete cascade,
  index paper_files_owner_idx (owner_id)
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

-- A note on deletion (spec section 6: deletion must be real deletion).
--
-- Reading material keeps no file: only the extracted text is stored, so there
-- is nothing else to remove. Papers do keep the file, held in paper_files, and
-- it is a blob in the row rather than a path on a disk precisely so that
-- deleting the document deletes the file with it -- no orphaned bytes left in
-- a storage bucket that nobody remembers to clear.
--
-- Deleting a document therefore removes its text, its file and its bookmarks,
-- by cascade, in one statement.

-- ---------------------------------------------------------------------------
-- The ARC survey (build spec section 7)
-- ---------------------------------------------------------------------------

-- Research data, kept apart from the reading tool at the database level as
-- spec section 6 asks: this table references no user, session or document,
-- and nothing references it. A row is a time and a set of answers keyed by
-- question id (src/lib/arc/questions.ts). No name, no school, no address.
create table if not exists arc_responses (
  id           char(36)  not null primary key,
  submitted_at timestamp not null default current_timestamp,
  answers      json      not null
) engine = innodb default charset = utf8mb4 collate = utf8mb4_unicode_ci;

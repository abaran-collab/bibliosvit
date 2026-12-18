"use strict";

const CONFIG = {
  booksUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQnvm5oVmKkn2ooJyz1hzvTOoDapMhtFlnq0bAtrKI_RB2FBdmVvw2Q2W4DS4QbDabA6lHDdVJR7Inj/pub?gid=1968799427&single=true&output=csv",

  eventsUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQnvm5oVmKkn2ooJyz1hzvTOoDapMhtFlnq0bAtrKI_RB2FBdmVvw2Q2W4DS4QbDabA6lHDdVJR7Inj/pub?gid=0&single=true&output=csv",

  readerFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLScujYTGhTPI5K5qSzURN6AFy1p6p4Sq0XT4Rogw0zu412PI2A/viewform?usp=dialog",

  bookingFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdKZEUU5qNMIqa55RWLOtfgvSGRCZiL139up4mO9o0FwVVhig/viewform?usp=publish-editor",

  readerEntryIds: {
    ticket: "",
    name: "",
    className: "",
    email: ""
  },

  bookingEntryIds: {
    bookId: "",
    bookTitle: "",
    readerName: "",
    ticket: ""
  }
};

const state = {
  books: [],
  events: [],
  selectedBook: null,
  toastTimeout: null,
  lastTicket: null
};

const elements = {
  booksGrid: document.getElementById("booksGrid"),
  booksLoading: document.getElementById("booksLoading"),
  booksError: document.getElementById("booksError"),
  booksErrorText: document.getElementById("booksErrorText"),
  booksEmpty: document.getElementById("booksEmpty"),
  bookCount: document.getElementById("bookCount"),

  newBooksGrid: document.getElementById("newBooksGrid"),
  newBooksEmpty: document.getElementById("newBooksEmpty"),

  eventsGrid: document.getElementById("eventsGrid"),
  eventsLoading: document.getElementById("eventsLoading"),
  eventsError: document.getElementById("eventsError"),
  eventsErrorText: document.getElementById("eventsErrorText"),
  eventsEmpty: document.getElementById("eventsEmpty"),

  searchInput: document.getElementById("searchInput"),
  genreFilter: document.getElementById("genreFilter"),
  statusFilter: document.getElementById("statusFilter"),
  sortSelect: document.getElementById("sortSelect"),

  bookModal: document.getElementById("bookModal"),
  bookModalContent: document.getElementById("bookModalContent"),

  bookingModal: document.getElementById("bookingModal"),
  bookingBookTitle: document.getElementById("bookingBookTitle"),
  bookingBookId: document.getElementById("bookingBookId"),
  bookingForm: document.getElementById("bookingForm"),
  bookingReaderName: document.getElementById("bookingReaderName"),
  bookingCardNumber: document.getElementById("bookingCardNumber"),

  ticketGenerator: document.getElementById("ticketGenerator"),
  ticketForm: document.getElementById("ticketForm"),
  ticketResult: document.getElementById("ticketResult"),
  readerName: document.getElementById("readerName"),
  readerClass: document.getElementById("readerClass"),
  ticketNameOut: document.getElementById("ticketNameOut"),
  ticketClassOut: document.getElementById("ticketClassOut"),
  ticketNumberOut: document.getElementById("ticketNumberOut"),
  ticketDateOut: document.getElementById("ticketDateOut"),
  ticketQr: document.getElementById("ticketQr"),
  ticketPreview: document.getElementById("ticketPreview"),
  ticketReaderFormLink: document.getElementById("ticketReaderFormLink"),

  toast: document.getElementById("toast"),
  menuToggle: document.getElementById("menuToggle"),
  mainNav: document.getElementById("mainNav"),
  backToTop: document.getElementById("backToTop")
};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

function cleanValue(value) {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/[\u200B-\u200D\u2060\u00A0]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");
}

function normalizeHeader(value) {
  return cleanValue(value)
    .replace(/[\s\u00A0]+/g, "")
    .toLocaleLowerCase("uk-UA");
}

function normalizeText(value) {
  return cleanValue(value).toLocaleLowerCase("uk-UA");
}

function isTrue(value) {
  return ["так", "true", "1", "yes", "так."].includes(
    normalizeText(value)
  );
}

function isReserved(value) {
  return normalizeText(value).includes("заброньована");
}

function showToast(message) {
  if (!elements.toast) return;

  elements.toast.textContent = message;
  elements.toast.classList.add("visible");

  clearTimeout(state.toastTimeout);

  state.toastTimeout = setTimeout(() => {
    elements.toast.classList.remove("visible");
  }, 3200);
}

function openModal(modal) {
  if (!modal) return;

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeModal(modal) {
  if (!modal) return;

  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");

  if (!document.querySelector(".modal-backdrop.open")) {
    document.body.classList.remove("modal-open");
  }
}

function openExternalForm(url, values, entryIds) {
  const allFieldsConfigured = Object.values(entryIds).every(Boolean);

  if (!allFieldsConfigured) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }

  const formUrl = new URL(url);
  formUrl.searchParams.set("usp", "pp_url");

  Object.entries(values).forEach(([key, value]) => {
    const entryId = entryIds[key];

    if (entryId) {
      formUrl.searchParams.set(`entry.${entryId}`, value);
    }
  });

  window.open(formUrl.toString(), "_blank", "noopener,noreferrer");
}

async function fetchCsv(url) {
  if (!window.Papa) {
    throw new Error("Не завантажилася бібліотека PapaParse.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(url, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(
        `Помилка завантаження Google Таблиці: ${response.status}.`
      );
    }

    const buffer = await response.arrayBuffer();
    const csvText = new TextDecoder("utf-8").decode(buffer);

    if (!csvText.trim()) {
      throw new Error("Google Таблиця не містить даних.");
    }

    const result = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normalizeHeader,
      transform: cleanValue
    });

    if (!result.meta.fields || !result.meta.fields.length) {
      throw new Error("Не вдалося прочитати заголовки CSV.");
    }

    const seriousErrors = result.errors.filter(error =>
      error.type === "Quotes" || error.type === "Delimiter"
    );

    if (seriousErrors.length) {
      throw new Error("Таблиця містить помилки формату CSV.");
    }

    return result.data.filter(row =>
      Object.values(row).some(value => cleanValue(value) !== "")
    );

  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Час очікування відповіді Google Таблиці минув.");
    }

    if (error instanceof TypeError) {
      throw new Error(
        "Помилка мережі або CORS. Перевір публікацію Google Таблиці."
      );
    }

    throw error;

  } finally {
    clearTimeout(timeout);
  }
}

function validateColumns(rows, requiredColumns, tableName) {
  if (!rows.length) {
    throw new Error(`Таблиця «${tableName}» порожня.`);
  }

  const columns = Object.keys(rows[0]).map(normalizeHeader);

  const missing = requiredColumns.filter(column =>
    !columns.includes(normalizeHeader(column))
  );

  if (missing.length) {
    throw new Error(
      `У таблиці «${tableName}» відсутні стовпці: ${missing.join(", ")}.`
    );
  }
}

function normalizeBook(row) {
  return {
    id: cleanValue(row["id"]),
    title: cleanValue(row["назва"]),
    author: cleanValue(row["автор"]),
    genre: cleanValue(row["жанр"]) || "Інше",
    year: cleanValue(row["рік"]),
    description: cleanValue(row["опис"]),
    cover: cleanValue(row["url_обкладинки"]),
    status: cleanValue(row["статус"]) || "Вільна",
    isNew: isTrue(row["новинка"])
  };
}

function normalizeEvent(row) {
  return {
    id: cleanValue(row["id"]),
    title: cleanValue(row["назва_події"]),
    date: cleanValue(row["дата"]),
    time: cleanValue(row["час"]),
    location: cleanValue(row["місце"]),
    description: cleanValue(row["опис"]),
    banner: cleanValue(row["url_банера"])
  };
}

function isValidImageUrl(url) {
  if (!url) return false;

  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function safeImage(url, alt, className = "") {
  if (!isValidImageUrl(url)) {
    return `
      <div class="${escapeHTML(className || "book-cover-placeholder")}"
           aria-label="${escapeHTML(alt)}">
        ✳
      </div>
    `;
  }

  return `
    <img
      class="${escapeHTML(className)}"
      src="${escapeHTML(url)}"
      alt="${escapeHTML(alt)}"
      loading="lazy"
      referrerpolicy="no-referrer"
    >
  `;
}

function setLoading(type, isLoading) {
  const loading = type === "books"
    ? elements.booksLoading
    : elements.eventsLoading;

  if (loading) loading.hidden = !isLoading;
}

function loadGenres() {
  if (!elements.genreFilter) return;

  const currentValue = elements.genreFilter.value;

  const genres = [...new Set(
    state.books.map(book => book.genre).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "uk"));

  elements.genreFilter.innerHTML =
    '<option value="">Усі жанри</option>';

  genres.forEach(genre => {
    const option = document.createElement("option");
    option.value = genre;
    option.textContent = genre;
    elements.genreFilter.appendChild(option);
  });

  if (genres.includes(currentValue)) {
    elements.genreFilter.value = currentValue;
  }
}

function getFilteredBooks() {
  const search = normalizeText(elements.searchInput.value);
  const genre = elements.genreFilter.value;
  const status = elements.statusFilter.value;
  const sort = elements.sortSelect.value;

  let books = state.books.filter(book => {
    const matchesSearch = !search ||
      normalizeText(book.title).includes(search) ||
      normalizeText(book.author).includes(search) ||
      normalizeText(book.genre).includes(search) ||
      normalizeText(book.id).includes(search);

    const matchesGenre = !genre || book.genre === genre;

    const matchesStatus = !status ||
      (status === "Вільна"
        ? !isReserved(book.status)
        : isReserved(book.status));

    return matchesSearch && matchesGenre && matchesStatus;
  });

  books = [...books];

  if (sort === "title") {
    books.sort((a, b) => a.title.localeCompare(b.title, "uk"));
  } else if (sort === "author") {
    books.sort((a, b) => a.author.localeCompare(b.author, "uk"));
  } else if (sort === "year-desc") {
    books.sort((a, b) => Number(b.year) - Number(a.year));
  } else if (sort === "year-asc") {
    books.sort((a, b) => Number(a.year) - Number(b.year));
  }

  return books;
}

function renderBookCard(book) {
  const reserved = isReserved(book.status);

  return `
    <article
      class="book-card"
      data-book-id="${escapeHTML(book.id)}"
      tabindex="0"
      role="button"
      aria-label="Детальніше про книгу ${escapeHTML(book.title)}"
    >
      <div class="book-cover-wrap">
        ${safeImage(book.cover, book.title, "book-cover")}

        ${book.isNew
          ? '<span class="book-badge">Новинка</span>'
          : ""
        }

        <span class="book-status ${reserved ? "reserved" : ""}">
          ${escapeHTML(book.status)}
        </span>
      </div>

      <div class="book-info">
        <span class="book-genre">
          ${escapeHTML(book.genre)}
        </span>

        <h3>${escapeHTML(book.title)}</h3>

        <p class="book-author">
          ${escapeHTML(book.author)}
        </p>

        <span class="book-card-link">
          Детальніше <span>↗</span>
        </span>
      </div>
    </article>
  `;
}

function renderBooks() {
  const books = getFilteredBooks();

  elements.bookCount.textContent =
    `Знайдено книг: ${books.length} із ${state.books.length}`;

  elements.booksGrid.innerHTML = books.map(renderBookCard).join("");

  elements.booksEmpty.hidden = books.length !== 0;
  elements.booksGrid.hidden = books.length === 0;
}

function renderNewBooks() {
  const newBooks = state.books.filter(book => book.isNew);

  elements.newBooksGrid.innerHTML = newBooks.slice(0, 6).map(book => `
    <article
      class="new-book-card"
      data-book-id="${escapeHTML(book.id)}"
      tabindex="0"
      role="button"
      aria-label="Детальніше про книгу ${escapeHTML(book.title)}"
    >
      ${safeImage(book.cover, book.title)}

      <div class="new-book-details">
        <span>${escapeHTML(book.genre)}</span>
        <h3>${escapeHTML(book.title)}</h3>
        <p>${escapeHTML(book.author)}</p>
        <small>Переглянути книгу ↗</small>
      </div>
    </article>
  `).join("");

  elements.newBooksEmpty.hidden = newBooks.length !== 0;
}

function parseDate(value) {
  const normalized = cleanValue(value);

  if (!normalized) return null;

  const isoMatch = normalized.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/
  );

  if (isoMatch) {
    return new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3])
    );
  }

  const ukMatch = normalized.match(
    /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/
  );

  if (ukMatch) {
    return new Date(
      Number(ukMatch[3]),
      Number(ukMatch[2]) - 1,
      Number(ukMatch[1])
    );
  }

  const parsed = new Date(normalized);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatEventDate(value) {
  const date = parseDate(value);

  if (!date) {
    return {
      day: "—",
      month: cleanValue(value) || "Дата уточнюється",
      full: cleanValue(value)
    };
  }

  const month = date.toLocaleDateString("uk-UA", {
    month: "long"
  });

  const full = date.toLocaleDateString("uk-UA", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  return {
    day: String(date.getDate()).padStart(2, "0"),
    month,
    full
  };
}

function renderEvents() {
  if (!state.events.length) {
    elements.eventsGrid.innerHTML = "";
    elements.eventsEmpty.hidden = false;
    return;
  }

  elements.eventsEmpty.hidden = true;

  elements.eventsGrid.innerHTML = state.events.map(event => {
    const date = formatEventDate(event.date);
    const parsedDate = parseDate(event.date);

    const upcoming = parsedDate &&
      parsedDate >= new Date(new Date().setHours(0, 0, 0, 0));

    return `
      <article class="event-card">
        <div class="event-image-wrap">
          ${safeImage(event.banner, event.title, "event-image")}

          <div class="event-date">
            <strong>${escapeHTML(date.day)}</strong>
            <span>${escapeHTML(date.month)}</span>
          </div>

          ${upcoming
            ? '<span class="event-upcoming">Найближча подія</span>'
            : ""
          }
        </div>

        <div class="event-content">
          <div class="event-meta">
            <span>
              ${escapeHTML(date.full || event.date || "Дата уточнюється")}
            </span>

            ${event.time
              ? `<span>${escapeHTML(event.time)}</span>`
              : ""
            }
          </div>

          <h3>${escapeHTML(event.title)}</h3>

          <p>${escapeHTML(event.description)}</p>

          ${event.location
            ? `<span class="event-location">⌖ ${escapeHTML(event.location)}</span>`
            : ""
          }
        </div>
      </article>
    `;
  }).join("");
}

function openBookDetails(bookId) {
  const book = state.books.find(item => item.id === bookId);

  if (!book) return;

  state.selectedBook = book;

  const reserved = isReserved(book.status);

  elements.bookModalContent.innerHTML = `
    <div class="book-modal-layout">
      ${safeImage(book.cover, book.title, "book-modal-cover")}

      <div class="book-modal-details">
        <span class="book-genre">
          ${escapeHTML(book.genre)}
        </span>

        <h2>${escapeHTML(book.title)}</h2>

        <p class="book-modal-author">
          ${escapeHTML(book.author)}
        </p>

        <p class="book-modal-description">
          ${escapeHTML(book.description || "Опис цієї книги поки не додано.")}
        </p>

        <p class="book-modal-year">
          Рік видання: ${escapeHTML(book.year || "Не вказано")}
        </p>

        <p class="book-modal-year">
          Статус: ${escapeHTML(book.status)}
        </p>

        <p class="book-modal-year">
          ID: ${escapeHTML(book.id)}
        </p>

        <button
          class="button ${reserved ? "button-light" : "button-dark"}"
          type="button"
          data-action="book-booking"
          ${reserved ? "disabled" : ""}
        >
          ${reserved ? "Книга заброньована" : "Забронювати книгу ↗"}
        </button>
      </div>
    </div>
  `;

  openModal(elements.bookModal);
}

function openBookingModal(book) {
  if (!book || isReserved(book.status)) {
    showToast("Ця книга вже заброньована.");
    return;
  }

  state.selectedBook = book;

  elements.bookingBookTitle.textContent = book.title;
  elements.bookingBookId.textContent = `ID книги: ${book.id}`;

  elements.bookingReaderName.value = "";
  elements.bookingCardNumber.value = "";

  closeModal(elements.bookModal);
  openModal(elements.bookingModal);
}

async function loadBooks() {
  setLoading("books", true);

  elements.booksError.hidden = true;
  elements.booksEmpty.hidden = true;

  try {
    const rows = await fetchCsv(CONFIG.booksUrl);

    validateColumns(
      rows,
      [
        "ID",
        "Назва",
        "Автор",
        "Жанр",
        "Рік",
        "Опис",
        "URL_обкладинки",
        "Статус",
        "Новинка"
      ],
      "Книги"
    );

    const books = rows
      .map(normalizeBook)
      .filter(book => book.id && book.title && book.author);

    if (!books.length) {
      throw new Error(
        "У таблиці немає книг із заповненими ID, назвою та автором."
      );
    }

    state.books = books;

    loadGenres();
    renderBooks();
    renderNewBooks();

  } catch (error) {
    elements.booksErrorText.textContent =
      error.message || "Невідома помилка.";

    elements.booksError.hidden = false;
    elements.bookCount.textContent = "Каталог тимчасово недоступний";
    elements.booksGrid.innerHTML = "";
    elements.newBooksGrid.innerHTML = "";
    elements.newBooksEmpty.hidden = false;

    console.error("Помилка завантаження книг:", error);

  } finally {
    setLoading("books", false);
  }
}

async function loadEvents() {
  setLoading("events", true);

  elements.eventsError.hidden = true;

  try {
    const rows = await fetchCsv(CONFIG.eventsUrl);

    validateColumns(
      rows,
      [
        "ID",
        "Назва_події",
        "Дата",
        "Час",
        "Місце",
        "Опис",
        "URL_банера"
      ],
      "Події"
    );

    state.events = rows
      .map(normalizeEvent)
      .filter(event => event.id && event.title);

    renderEvents();

  } catch (error) {
    elements.eventsErrorText.textContent =
      error.message || "Невідома помилка.";

    elements.eventsError.hidden = false;
    elements.eventsGrid.innerHTML = "";
    elements.eventsEmpty.hidden = true;

    console.error("Помилка завантаження подій:", error);

  } finally {
    setLoading("events", false);
  }
}

function createTicketNumber() {
  const year = new Date().getFullYear();
  const storageKey = `bibliosvit-ticket-counter-${year}`;

  let nextNumber = 1;

  try {
    const previousNumber = Number(
      localStorage.getItem(storageKey)
    );

    if (Number.isInteger(previousNumber) && previousNumber > 0) {
      nextNumber = previousNumber + 1;
    }

    localStorage.setItem(storageKey, String(nextNumber));

  } catch {
    nextNumber = Math.floor(Math.random() * 900000) + 100000;
  }

  return `LIB-${year}-${String(nextNumber).padStart(3, "0")}`;
}

function formatToday() {
  return new Date().toLocaleDateString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function createQRCode(ticketNumber) {
  elements.ticketQr.innerHTML = "";

  if (!window.QRCode) {
    elements.ticketQr.textContent = ticketNumber;
    return;
  }

  new QRCode(elements.ticketQr, {
    text: ticketNumber,
    width: 105,
    height: 105,
    colorDark: "#173d32",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.H
  });
}

function generateTicket(event) {
  event.preventDefault();

  const name = cleanValue(elements.readerName.value);
  const className = cleanValue(elements.readerClass.value);

  if (!name || !className) {
    showToast("Заповни всі поля.");
    return;
  }

  const ticketNumber = createTicketNumber();

  state.lastTicket = {
    name,
    className,
    ticketNumber,
    date: formatToday()
  };

  elements.ticketNameOut.textContent = name;
  elements.ticketClassOut.textContent = className;
  elements.ticketNumberOut.textContent = ticketNumber;
  elements.ticketDateOut.textContent = state.lastTicket.date;

  createQRCode(ticketNumber);

  elements.ticketResult.hidden = false;
  elements.ticketForm.hidden = true;

  elements.ticketReaderFormLink.href = CONFIG.readerFormUrl;

  showToast("Квиток створено. Це не підтверджує реєстрацію.");
}

function resetTicketForm() {
  elements.ticketForm.reset();
  elements.ticketForm.hidden = false;
  elements.ticketResult.hidden = true;
  elements.ticketQr.innerHTML = "";

  state.lastTicket = null;
}

async function downloadTicket() {
  if (!state.lastTicket) {
    showToast("Спочатку створи читацький квиток.");
    return;
  }

  if (!window.html2canvas) {
    showToast("Бібліотека створення PNG недоступна.");
    return;
  }

  try {
    const canvas = await html2canvas(elements.ticketPreview, {
      scale: 3,
      backgroundColor: "#f0eadc",
      useCORS: true
    });

    const link = document.createElement("a");

    link.download = `${state.lastTicket.ticketNumber}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();

    showToast("Квиток збережено у форматі PNG.");

  } catch (error) {
    console.error("Помилка створення PNG:", error);
    showToast("Не вдалося зберегти квиток.");
  }
}

function printTicket() {
  if (!state.lastTicket) {
    showToast("Спочатку створи читацький квиток.");
    return;
  }

  window.print();
}

async function copyTicketNumber() {
  if (!state.lastTicket) {
    showToast("Спочатку створи читацький квиток.");
    return;
  }

  try {
    await navigator.clipboard.writeText(
      state.lastTicket.ticketNumber
    );

    showToast("Номер квитка скопійовано.");

  } catch {
    const temporaryInput = document.createElement("textarea");

    temporaryInput.value = state.lastTicket.ticketNumber;
    document.body.appendChild(temporaryInput);

    temporaryInput.select();

    const copied = document.execCommand("copy");

    temporaryInput.remove();

    showToast(
      copied
        ? "Номер квитка скопійовано."
        : "Не вдалося скопіювати номер."
    );
  }
}

function handleBookingSubmit(event) {
  event.preventDefault();

  const book = state.selectedBook;

  if (!book) {
    showToast("Спочатку обери книгу.");
    return;
  }

  if (isReserved(book.status)) {
    closeModal(elements.bookingModal);
    showToast("Ця книга вже заброньована.");
    return;
  }

  const readerName = cleanValue(
    elements.bookingReaderName.value
  );

  const ticketNumber = cleanValue(
    elements.bookingCardNumber.value
  );

  if (!readerName || !ticketNumber) {
    showToast("Заповни всі поля.");
    return;
  }

  const values = {
    bookId: book.id,
    bookTitle: book.title,
    readerName,
    ticket: ticketNumber
  };

  openExternalForm(
    CONFIG.bookingFormUrl,
    values,
    CONFIG.bookingEntryIds
  );

  closeModal(elements.bookingModal);

  showToast(
    "Відкрито форму бронювання. Заверши її заповнення."
  );
}

function handleBookGridClick(event) {
  const card = event.target.closest("[data-book-id]");

  if (!card) return;

  openBookDetails(card.dataset.bookId);
}

function handleBookGridKeydown(event) {
  if (event.key !== "Enter" && event.key !== " ") return;

  const card = event.target.closest("[data-book-id]");

  if (!card) return;

  event.preventDefault();

  openBookDetails(card.dataset.bookId);
}

function handleDocumentClick(event) {
  const closeButton = event.target.closest("[data-close]");

  if (closeButton) {
    closeModal(
      document.getElementById(closeButton.dataset.close)
    );

    return;
  }

  const actionButton = event.target.closest("[data-action]");

  if (
    actionButton &&
    actionButton.dataset.action === "book-booking"
  ) {
    openBookingModal(state.selectedBook);
    return;
  }

  if (event.target.classList.contains("modal-backdrop")) {
    closeModal(event.target);
  }
}

function resetFilters() {
  elements.searchInput.value = "";
  elements.genreFilter.value = "";
  elements.statusFilter.value = "";
  elements.sortSelect.value = "title";

  renderBooks();
}

function initializeNavigation() {
  if (elements.menuToggle && elements.mainNav) {
    elements.menuToggle.addEventListener("click", () => {
      const isOpen = elements.mainNav.classList.toggle("open");

      elements.menuToggle.setAttribute(
        "aria-expanded",
        String(isOpen)
      );
    });

    elements.mainNav.querySelectorAll("a").forEach(link => {
      link.addEventListener("click", () => {
        elements.mainNav.classList.remove("open");

        elements.menuToggle.setAttribute(
          "aria-expanded",
          "false"
        );
      });
    });
  }

  if (elements.backToTop) {
    window.addEventListener("scroll", () => {
      elements.backToTop.classList.toggle(
        "visible",
        window.scrollY > 450
      );
    });

    elements.backToTop.addEventListener("click", () => {
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });
  }
}

function initializeCatalog() {
  elements.searchInput.addEventListener("input", renderBooks);
  elements.genreFilter.addEventListener("change", renderBooks);
  elements.statusFilter.addEventListener("change", renderBooks);
  elements.sortSelect.addEventListener("change", renderBooks);

  elements.booksGrid.addEventListener(
    "click",
    handleBookGridClick
  );

  elements.booksGrid.addEventListener(
    "keydown",
    handleBookGridKeydown
  );

  elements.newBooksGrid.addEventListener(
    "click",
    handleBookGridClick
  );

  elements.newBooksGrid.addEventListener(
    "keydown",
    handleBookGridKeydown
  );

  document.getElementById("refreshBooks")
    .addEventListener("click", loadBooks);

  document.getElementById("retryBooks")
    .addEventListener("click", loadBooks);

  document.getElementById("retryEvents")
    .addEventListener("click", loadEvents);

  document.getElementById("resetFilters")
    .addEventListener("click", resetFilters);

  document.getElementById("emptyReset")
    .addEventListener("click", resetFilters);
}

function initializeReader() {
  document.getElementById("showTicketForm")
    .addEventListener("click", () => {
      resetTicketForm();
      openModal(elements.ticketGenerator);
    });

  document.getElementById("closeTicketForm")
    .addEventListener("click", () => {
      closeModal(elements.ticketGenerator);
    });

  elements.ticketForm.addEventListener(
    "submit",
    generateTicket
  );

  document.getElementById("downloadTicket")
    .addEventListener("click", downloadTicket);

  document.getElementById("printTicket")
    .addEventListener("click", printTicket);

  document.getElementById("copyTicket")
    .addEventListener("click", copyTicketNumber);

  elements.bookingForm.addEventListener(
    "submit",
    handleBookingSubmit
  );
}

function initializeModals() {
  document.addEventListener("click", handleDocumentClick);

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      document.querySelectorAll(".modal-backdrop.open")
        .forEach(modal => closeModal(modal));
    }
  });
}

function initializeImageFallbacks() {
  document.addEventListener("error", event => {
    if (event.target.tagName !== "IMG") return;

    const image = event.target;
    const placeholder = document.createElement("div");

    placeholder.className =
      image.className.includes("book-modal-cover")
        ? "book-cover-placeholder"
        : image.className.includes("event-image")
          ? "event-image"
          : image.className.includes("new-book")
            ? "new-book-placeholder"
            : "book-cover-placeholder";

    placeholder.textContent = "✳";

    placeholder.setAttribute(
      "aria-label",
      image.alt || "Зображення недоступне"
    );

    image.replaceWith(placeholder);
  }, true);
}

function initializeApp() {
  initializeNavigation();
  initializeCatalog();
  initializeReader();
  initializeModals();
  initializeImageFallbacks();

  loadBooks();
  loadEvents();
}

document.addEventListener(
  "DOMContentLoaded",
  initializeApp
);

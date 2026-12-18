"use strict";

const CONFIG = {
  booksUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQnvm5oVmKkn2ooJyz1hzvTOoDapMhtFlnq0bAtrKI_RB2FBdmVvw2Q2W4DS4QbDabA6lHDdVJR7Inj/pub?gid=0&single=true&output=csv",

  eventsUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQnvm5oVmKkn2ooJyz1hzvTOoDapMhtFlnq0bAtrKI_RB2FBdmVvw2Q2W4DS4QbDabA6lHDdVJR7Inj/pub?gid=1968799427&single=true&output=csv",

  readerFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLScujYTGhTPI5K5qSzURN6AFy1p6p4Sq0XT4Rogw0zu412PI2A/viewform?usp=dialog",

  bookingFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSdKZEUU5qNMIqa55RWLOtfgvSGRCZiL139up4mO9o0FwVVhig/viewform?usp=publish-editor",

  bookingEntryIds: {
    bookId: "",
    bookTitle: "",
    readerName: "",
    ticket: ""
  },

  readerEntryIds: {
    ticket: "",
    name: "",
    className: "",
    email: ""
  }
};

const state = {
  books: [],
  events: [],
  selectedBook: null,
  lastTicket: null
};

const $ = id => document.getElementById(id);

function cleanValue(value) {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/[\u200B-\u200D\u2060\u00A0]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeader(value) {
  return cleanValue(value)
    .normalize("NFC")
    .replace(/[\s\u00A0]+/g, "")
    .toLocaleLowerCase("uk-UA");
}

function normalizeText(value) {
  return cleanValue(value)
    .normalize("NFC")
    .toLocaleLowerCase("uk-UA");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showToast(message) {
  const toast = $("toast");

  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("visible");

  clearTimeout(showToast.timer);

  showToast.timer = setTimeout(() => {
    toast.classList.remove("visible");
  }, 3500);
}

function isReserved(status) {
  return normalizeText(status).includes("заброньована");
}

function isNew(value) {
  return ["так", "true", "1", "yes"].includes(normalizeText(value));
}

function setLoading(type, visible) {
  const element = $(type === "books" ? "booksLoading" : "eventsLoading");

  if (element) element.hidden = !visible;
}

function showError(type, message) {
  const box = $(type === "books" ? "booksError" : "eventsError");
  const text = $(type === "books" ? "booksErrorText" : "eventsErrorText");

  if (text) text.textContent = message;
  if (box) box.hidden = false;
}

function hideError(type) {
  const box = $(type === "books" ? "booksError" : "eventsError");

  if (box) box.hidden = true;
}

function normalizeRows(rows) {
  return rows.map(row => {
    const normalized = {};

    Object.entries(row).forEach(([key, value]) => {
      normalized[normalizeHeader(key)] = cleanValue(value);
    });

    return normalized;
  });
}

function getColumn(row, name) {
  return row[normalizeHeader(name)] || "";
}

async function fetchCSV(url, requiredColumns, label) {
  if (typeof Papa === "undefined") {
    throw new Error("Бібліотека PapaParse не завантажилася.");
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
      throw new Error(`Помилка сервера Google (${response.status}).`);
    }

    const buffer = await response.arrayBuffer();
    const text = new TextDecoder("utf-8").decode(buffer);

    if (!text.trim()) {
      throw new Error(`Таблиця «${label}» порожня.`);
    }

    const result = Papa.parse(text, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normalizeHeader,
      transform: cleanValue
    });

    if (!result.meta.fields || !result.meta.fields.length) {
      throw new Error("Не вдалося прочитати заголовки CSV.");
    }

    const fields = result.meta.fields.map(normalizeHeader);

    const missing = requiredColumns.filter(column =>
      !fields.includes(normalizeHeader(column))
    );

    if (missing.length) {
      throw new Error(
        `У таблиці «${label}» не знайдено стовпці: ${missing.join(", ")}. Отримані заголовки: ${result.meta.fields.join(", ")}`
      );
    }

    if (result.errors.length) {
      const serious = result.errors.filter(error =>
        error.type === "Quotes" ||
        error.type === "Delimiter"
      );

      if (serious.length) {
        throw new Error("Помилка структури CSV-файлу.");
      }
    }

    return normalizeRows(result.data).filter(row =>
      Object.values(row).some(value => value !== "")
    );

  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Час очікування Google Таблиці минув.");
    }

    if (error instanceof TypeError) {
      throw new Error(
        "Помилка мережі або доступу CORS. Перевір, чи опублікована Google Таблиця у форматі CSV."
      );
    }

    throw error;

  } finally {
    clearTimeout(timeout);
  }
}

function normalizeBook(row) {
  return {
    id: getColumn(row, "ID"),
    title: getColumn(row, "Назва"),
    author: getColumn(row, "Автор"),
    genre: getColumn(row, "Жанр") || "Інше",
    year: getColumn(row, "Рік"),
    description: getColumn(row, "Опис"),
    cover: getColumn(row, "URL_обкладинки"),
    status: getColumn(row, "Статус") || "Вільна",
    isNew: isNew(getColumn(row, "Новинка"))
  };
}

function normalizeEvent(row) {
  return {
    id: getColumn(row, "ID"),
    title: getColumn(row, "Назва_події"),
    date: getColumn(row, "Дата"),
    time: getColumn(row, "Час"),
    location: getColumn(row, "Місце"),
    description: getColumn(row, "Опис"),
    banner: getColumn(row, "URL_банера")
  };
}

function validImage(url) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function imageHTML(url, alt, className) {
  if (!validImage(url)) {
    return `<div class="${className}-placeholder">✳</div>`;
  }

  return `
    <img
      class="${className}"
      src="${escapeHTML(url)}"
      alt="${escapeHTML(alt)}"
      loading="lazy"
      referrerpolicy="no-referrer"
    >
  `;
}

function renderBooks() {
  const grid = $("booksGrid");
  const count = $("bookCount");
  const empty = $("booksEmpty");

  if (!grid) return;

  const search = normalizeText($("searchInput")?.value);
  const genre = $("genreFilter")?.value || "";
  const status = $("statusFilter")?.value || "";
  const sort = $("sortSelect")?.value || "title";

  let books = state.books.filter(book => {
    const matchesSearch = !search || [
      book.title,
      book.author,
      book.genre,
      book.id,
      book.description
    ].some(value => normalizeText(value).includes(search));

    const matchesGenre = !genre || book.genre === genre;

    const matchesStatus = !status || (
      status === "Вільна"
        ? !isReserved(book.status)
        : isReserved(book.status)
    );

    return matchesSearch && matchesGenre && matchesStatus;
  });

  if (sort === "title") {
    books.sort((a, b) => a.title.localeCompare(b.title, "uk"));
  }

  if (sort === "author") {
    books.sort((a, b) => a.author.localeCompare(b.author, "uk"));
  }

  if (sort === "year-desc") {
    books.sort((a, b) => Number(b.year) - Number(a.year));
  }

  if (sort === "year-asc") {
    books.sort((a, b) => Number(a.year) - Number(b.year));
  }

  grid.innerHTML = books.map(book => {
    const reserved = isReserved(book.status);

    return `
      <article
        class="book-card"
        data-book-id="${escapeHTML(book.id)}"
        tabindex="0"
        role="button"
        aria-label="Детальніше про ${escapeHTML(book.title)}"
      >
        <div class="book-cover-wrap">
          ${imageHTML(book.cover, book.title, "book-cover")}

          ${book.isNew
            ? '<span class="book-badge">Новинка</span>'
            : ""
          }

          <span class="book-status ${reserved ? "reserved" : ""}">
            ${escapeHTML(book.status)}
          </span>
        </div>

        <div class="book-info">
          <span class="book-genre">${escapeHTML(book.genre)}</span>
          <h3>${escapeHTML(book.title)}</h3>
          <p class="book-author">${escapeHTML(book.author)}</p>
          <span class="book-card-link">Детальніше ↗</span>
        </div>
      </article>
    `;
  }).join("");

  if (count) {
    count.textContent = `Знайдено книг: ${books.length} із ${state.books.length}`;
  }

  if (empty) empty.hidden = books.length !== 0;
  grid.hidden = books.length === 0;
}

function renderNewBooks() {
  const grid = $("newBooksGrid");
  const empty = $("newBooksEmpty");

  if (!grid) return;

  const books = state.books.filter(book => book.isNew);

  grid.innerHTML = books.map(book => `
    <article
      class="new-book-card"
      data-book-id="${escapeHTML(book.id)}"
      tabindex="0"
      role="button"
    >
      ${imageHTML(book.cover, book.title, "new-book-image")}

      <div class="new-book-details">
        <span>${escapeHTML(book.genre)}</span>
        <h3>${escapeHTML(book.title)}</h3>
        <p>${escapeHTML(book.author)}</p>
        <small>Переглянути книгу ↗</small>
      </div>
    </article>
  `).join("");

  if (empty) empty.hidden = books.length > 0;
}

function loadGenres() {
  const select = $("genreFilter");

  if (!select) return;

  const current = select.value;

  const genres = [...new Set(
    state.books.map(book => book.genre).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "uk"));

  select.innerHTML = '<option value="">Усі жанри</option>';

  genres.forEach(genre => {
    const option = document.createElement("option");
    option.value = genre;
    option.textContent = genre;
    select.appendChild(option);
  });

  if (genres.includes(current)) {
    select.value = current;
  }
}

async function loadBooks() {
  setLoading("books", true);
  hideError("books");

  if ($("booksGrid")) $("booksGrid").innerHTML = "";
  if ($("booksEmpty")) $("booksEmpty").hidden = true;

  try {
    const rows = await fetchCSV(
      CONFIG.booksUrl,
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
      "Books"
    );

    const books = rows
      .map(normalizeBook)
      .filter(book => book.id && book.title && book.author);

    if (!books.length) {
      throw new Error("У таблиці не знайдено книг із заповненими обов'язковими даними.");
    }

    state.books = books;

    loadGenres();
    renderBooks();
    renderNewBooks();

  } catch (error) {
    console.error("BOOKS CSV:", error);

    showError("books", error.message);

    if ($("bookCount")) {
      $("bookCount").textContent = "Каталог тимчасово недоступний";
    }

    if ($("booksGrid")) $("booksGrid").innerHTML = "";
    if ($("newBooksGrid")) $("newBooksGrid").innerHTML = "";

  } finally {
    setLoading("books", false);
  }
}

function parseDate(value) {
  const text = cleanValue(value);

  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);

  if (match) {
    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    );
  }

  match = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);

  if (match) {
    return new Date(
      Number(match[3]),
      Number(match[2]) - 1,
      Number(match[1])
    );
  }

  const date = new Date(text);

  return Number.isNaN(date.getTime()) ? null : date;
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

  return {
    day: String(date.getDate()).padStart(2, "0"),
    month: date.toLocaleDateString("uk-UA", { month: "long" }),
    full: date.toLocaleDateString("uk-UA", {
      day: "numeric",
      month: "long",
      year: "numeric"
    })
  };
}

function renderEvents() {
  const grid = $("eventsGrid");
  const empty = $("eventsEmpty");

  if (!grid) return;

  if (!state.events.length) {
    grid.innerHTML = "";
    if (empty) empty.hidden = false;
    return;
  }

  if (empty) empty.hidden = true;

  grid.innerHTML = state.events.map(event => {
    const date = formatEventDate(event.date);
    const eventDate = parseDate(event.date);
    const isUpcoming = eventDate && eventDate >= new Date(
      new Date().setHours(0, 0, 0, 0)
    );

    return `
      <article class="event-card">
        <div class="event-image-wrap">
          ${imageHTML(event.banner, event.title, "event-image")}

          <div class="event-date">
            <strong>${escapeHTML(date.day)}</strong>
            <span>${escapeHTML(date.month)}</span>
          </div>

          ${isUpcoming
            ? '<span class="event-upcoming">Найближча подія</span>'
            : ""
          }
        </div>

        <div class="event-content">
          <div class="event-meta">
            <span>${escapeHTML(date.full || event.date)}</span>
            <span>${escapeHTML(event.time)}</span>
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

async function loadEvents() {
  setLoading("events", true);
  hideError("events");

  try {
    const rows = await fetchCSV(
      CONFIG.eventsUrl,
      [
        "ID",
        "Назва_події",
        "Дата",
        "Час",
        "Місце",
        "Опис",
        "URL_банера"
      ],
      "Events"
    );

    state.events = rows
      .map(normalizeEvent)
      .filter(event => event.id && event.title);

    renderEvents();

  } catch (error) {
    console.error("EVENTS CSV:", error);

    showError("events", error.message);

    if ($("eventsGrid")) $("eventsGrid").innerHTML = "";

  } finally {
    setLoading("events", false);
  }
}

function openModal(id) {
  const modal = $(id);

  if (!modal) return;

  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeModal(id) {
  const modal = $(id);

  if (!modal) return;

  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");

  if (!document.querySelector(".modal-backdrop.open")) {
    document.body.classList.remove("modal-open");
  }
}

function openBookDetails(id) {
  const book = state.books.find(item => item.id === id);

  if (!book) return;

  state.selectedBook = book;

  const reserved = isReserved(book.status);

  $("bookModalContent").innerHTML = `
    <div class="book-modal-layout">

      ${imageHTML(book.cover, book.title, "book-modal-cover")}

      <div class="book-modal-details">
        <span class="book-genre">${escapeHTML(book.genre)}</span>

        <h2>${escapeHTML(book.title)}</h2>

        <p class="book-modal-author">
          ${escapeHTML(book.author)}
        </p>

        <p class="book-modal-description">
          ${escapeHTML(book.description || "Опис відсутній.")}
        </p>

        <p>Рік видання: ${escapeHTML(book.year || "Не вказано")}</p>

        <p>Статус: ${escapeHTML(book.status)}</p>

        <p>ID: ${escapeHTML(book.id)}</p>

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

  openModal("bookModal");
}

function openBookingModal(book) {
  if (!book || isReserved(book.status)) {
    showToast("Ця книга вже заброньована.");
    return;
  }

  state.selectedBook = book;

  $("bookingBookTitle").textContent = book.title;
  $("bookingBookId").textContent = `ID книги: ${book.id}`;

  $("bookingReaderName").value = "";
  $("bookingCardNumber").value = "";

  closeModal("bookModal");
  openModal("bookingModal");
}

function openGoogleForm(url, values, entryIds) {
  const allConfigured = Object.values(entryIds).every(Boolean);

  if (!allConfigured) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }

  const formUrl = new URL(url);

  formUrl.searchParams.set("usp", "pp_url");

  Object.entries(values).forEach(([key, value]) => {
    if (entryIds[key]) {
      formUrl.searchParams.set(
        `entry.${entryIds[key]}`,
        value
      );
    }
  });

  window.open(formUrl.toString(), "_blank", "noopener,noreferrer");
}

function handleBooking(event) {
  event.preventDefault();

  const book = state.selectedBook;

  if (!book || isReserved(book.status)) {
    showToast("Книга вже недоступна для бронювання.");
    closeModal("bookingModal");
    return;
  }

  const readerName = cleanValue($("bookingReaderName").value);
  const ticket = cleanValue($("bookingCardNumber").value);

  if (!readerName || !ticket) {
    showToast("Заповни всі поля.");
    return;
  }

  openGoogleForm(
    CONFIG.bookingFormUrl,
    {
      bookId: book.id,
      bookTitle: book.title,
      readerName,
      ticket
    },
    CONFIG.bookingEntryIds
  );

  closeModal("bookingModal");

  showToast("Відкрито Google Форму. Заверши відправлення заявки.");
}

function createTicketNumber() {
  const year = new Date().getFullYear();
  const key = `bibliosvit-ticket-${year}`;

  let number = 1;

  try {
    number = Number(localStorage.getItem(key) || 0) + 1;

    localStorage.setItem(key, String(number));

  } catch {
    number = Math.floor(Math.random() * 900000) + 100000;
  }

  return `LIB-${year}-${String(number).padStart(3, "0")}`;
}

function generateTicket(event) {
  event.preventDefault();

  const name = cleanValue($("readerName").value);
  const className = cleanValue($("readerClass").value);

  if (!name || !className) {
    showToast("Заповни всі поля.");
    return;
  }

  const ticketNumber = createTicketNumber();

  state.lastTicket = {
    name,
    className,
    ticketNumber,
    date: new Date().toLocaleDateString("uk-UA")
  };

  $("ticketNameOut").textContent = name;
  $("ticketClassOut").textContent = className;
  $("ticketNumberOut").textContent = ticketNumber;
  $("ticketDateOut").textContent = state.lastTicket.date;

  $("ticketQr").innerHTML = "";

  if (window.QRCode) {
    new QRCode($("ticketQr"), {
      text: ticketNumber,
      width: 105,
      height: 105,
      colorDark: "#173d32",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.H
    });
  } else {
    $("ticketQr").textContent = ticketNumber;
  }

  $("ticketForm").hidden = true;
  $("ticketResult").hidden = false;

  showToast("Квиток створено. Це ще не підтверджує реєстрацію.");
}

async function downloadTicket() {
  if (!state.lastTicket) return;

  if (!window.html2canvas) {
    showToast("Бібліотека створення PNG недоступна.");
    return;
  }

  try {
    const canvas = await html2canvas($("ticketPreview"), {
      scale: 3,
      backgroundColor: "#f0eadc",
      useCORS: true
    });

    const link = document.createElement("a");

    link.download = `${state.lastTicket.ticketNumber}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();

    showToast("Квиток збережено.");

  } catch (error) {
    console.error(error);
    showToast("Не вдалося створити PNG.");
  }
}

function printTicket() {
  if (!state.lastTicket) return;
  window.print();
}

async function copyTicket() {
  if (!state.lastTicket) return;

  try {
    await navigator.clipboard.writeText(
      state.lastTicket.ticketNumber
    );

    showToast("Номер скопійовано.");

  } catch {
    showToast(`Номер квитка: ${state.lastTicket.ticketNumber}`);
  }
}

function resetTicket() {
  $("ticketForm").reset();
  $("ticketForm").hidden = false;
  $("ticketResult").hidden = true;
  $("ticketQr").innerHTML = "";

  state.lastTicket = null;
}

function resetFilters() {
  $("searchInput").value = "";
  $("genreFilter").value = "";
  $("statusFilter").value = "";
  $("sortSelect").value = "title";

  renderBooks();
}

function initializeNavigation() {
  const menu = $("menuToggle");
  const nav = $("mainNav");

  if (menu && nav) {
    menu.addEventListener("click", () => {
      const opened = nav.classList.toggle("open");

      menu.setAttribute("aria-expanded", String(opened));
    });

    nav.querySelectorAll("a").forEach(link => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        menu.setAttribute("aria-expanded", "false");
      });
    });
  }

  const topButton = $("backToTop");

  if (topButton) {
    window.addEventListener("scroll", () => {
      topButton.classList.toggle(
        "visible",
        window.scrollY > 450
      );
    });

    topButton.addEventListener("click", () => {
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    });
  }
}

function initializeCatalog() {
  ["searchInput", "genreFilter", "statusFilter", "sortSelect"]
    .forEach(id => {
      const element = $(id);

      if (element) {
        element.addEventListener(
          id === "searchInput" ? "input" : "change",
          renderBooks
        );
      }
    });

  ["refreshBooks", "retryBooks"].forEach(id => {
    $(id)?.addEventListener("click", loadBooks);
  });

  $("retryEvents")?.addEventListener("click", loadEvents);

  ["resetFilters", "emptyReset"].forEach(id => {
    $(id)?.addEventListener("click", resetFilters);
  });

  ["booksGrid", "newBooksGrid"].forEach(id => {
    const grid = $(id);

    if (!grid) return;

    grid.addEventListener("click", event => {
      const card = event.target.closest("[data-book-id]");

      if (card) openBookDetails(card.dataset.bookId);
    });

    grid.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;

      const card = event.target.closest("[data-book-id]");

      if (!card) return;

      event.preventDefault();
      openBookDetails(card.dataset.bookId);
    });
  });
}

function initializeModals() {
  document.addEventListener("click", event => {
    const closeButton = event.target.closest("[data-close]");

    if (closeButton) {
      closeModal(closeButton.dataset.close);
      return;
    }

    if (event.target.classList.contains("modal-backdrop")) {
      event.target.classList.remove("open");
      event.target.setAttribute("aria-hidden", "true");

      if (!document.querySelector(".modal-backdrop.open")) {
        document.body.classList.remove("modal-open");
      }
    }

    const action = event.target.closest("[data-action]");

    if (action?.dataset.action === "book-booking") {
      openBookingModal(state.selectedBook);
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      document.querySelectorAll(".modal-backdrop.open")
        .forEach(modal => {
          modal.classList.remove("open");
          modal.setAttribute("aria-hidden", "true");
        });

      document.body.classList.remove("modal-open");
    }
  });
}

function initializeReader() {
  $("showTicketForm")?.addEventListener("click", () => {
    resetTicket();
    openModal("ticketGenerator");
  });

  $("closeTicketForm")?.addEventListener("click", () => {
    closeModal("ticketGenerator");
  });

  $("ticketForm")?.addEventListener("submit", generateTicket);

  $("bookingForm")?.addEventListener("submit", handleBooking);

  $("downloadTicket")?.addEventListener("click", downloadTicket);

  $("printTicket")?.addEventListener("click", printTicket);

  $("copyTicket")?.addEventListener("click", copyTicket);
}

function initializeImages() {
  document.addEventListener("error", event => {
    if (event.target.tagName !== "IMG") return;

    const img = event.target;
    const placeholder = document.createElement("div");

    placeholder.className =
      img.className === "event-image"
        ? "event-image-placeholder"
        : img.className === "new-book-image"
          ? "new-book-image-placeholder"
          : "book-cover-placeholder";

    placeholder.textContent = "✳";

    img.replaceWith(placeholder);

  }, true);
}

function initializeApp() {
  initializeNavigation();
  initializeCatalog();
  initializeModals();
  initializeReader();
  initializeImages();

  $("openReaderForm")?.setAttribute("href", CONFIG.readerFormUrl);

  $("ticketReaderFormLink")?.setAttribute("href", CONFIG.readerFormUrl);

  loadBooks();
  loadEvents();
}

document.addEventListener("DOMContentLoaded", initializeApp);

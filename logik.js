// Reine Rechen- und Prüffunktionen des Budgetplaners.
// Sie greifen nicht auf die Seite zu und lassen sich deshalb mit tests/logik.test.mjs prüfen.
// Bewusst ein normales Skript (kein Modul), damit die App auch per Doppelklick (file://) startet.
(function (root) {
  'use strict';

  const CATEGORIES = ['Essen', 'Freizeit', 'Technik', 'Taschengeld', 'Job', 'Sonstiges'];

  const pad = n => String(n).padStart(2, '0');
  function monthKey(y, m) { return `${y}-${pad(m + 1)}`; }
  function centsToInput(cents) { return (cents / 100).toFixed(2).replace('.', ','); }

  // Gibt {cents} oder {error} zurück. Erlaubt 12,50 und 12.50 (auch mit €-Zeichen).
  function parseAmount(str) {
    const s = String(str ?? '').trim().replace(/\s/g, '').replace(/€/g, '');
    if (s === '') return { error: 'Bitte gib einen Betrag ein.' };
    if (s.startsWith('-')) return { error: 'Der Betrag darf nicht negativ sein.' };
    if (!/^\d{1,9}([.,]\d{1,2})?$/.test(s)) return { error: 'Ungültiger Betrag. Bitte so eingeben: 12,50' };
    const [i, f = ''] = s.split(/[.,]/);
    const cents = parseInt(i, 10) * 100 + parseInt((f + '00').slice(0, 2), 10);
    if (cents <= 0) return { error: 'Der Betrag muss größer als 0 sein.' };
    return { cents };
  }

  function validDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return y >= 1900 && y <= 2100 && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function validEntry(e) {
    return !!e && typeof e.id === 'string' && e.id !== '' && (e.type === 'ein' || e.type === 'aus') &&
      Number.isInteger(e.amount) && e.amount > 0 && validDate(e.date) && typeof e.category === 'string';
  }

  // Kontostand (alle Monate) sowie Einnahmen, Ausgaben und Kategorien des gewählten Monats
  function summarize(entries, year, month) {
    const key = monthKey(year, month);
    const monthEntries = entries.filter(e => e.date.slice(0, 7) === key);
    const balance = entries.reduce((s, e) => s + (e.type === 'ein' ? e.amount : -e.amount), 0);
    const income = monthEntries.filter(e => e.type === 'ein').reduce((s, e) => s + e.amount, 0);
    const expense = monthEntries.filter(e => e.type === 'aus').reduce((s, e) => s + e.amount, 0);
    const byCategory = {};
    monthEntries.filter(e => e.type === 'aus').forEach(e => { byCategory[e.category] = (byCategory[e.category] || 0) + e.amount; });
    return { monthEntries, balance, income, expense, byCategory };
  }

  // Sparziel-Fortschritt in Prozent (0–100)
  function goalPercent(balance, goal) {
    if (!goal) return 0;
    return Math.min(100, Math.max(0, balance / goal * 100));
  }

  root.BudgetLogik = { CATEGORIES, pad, monthKey, centsToInput, parseAmount, validDate, validEntry, summarize, goalPercent };
})(typeof window !== 'undefined' ? window : globalThis);

import { describe, it, expect } from "vitest";
import { sheetCsvUrl, csvToText } from "../lib/sheet.js";

describe("sheetCsvUrl", () => {
  it("converts a Google Sheets link to its CSV export", () => {
    expect(sheetCsvUrl("https://docs.google.com/spreadsheets/d/abc_123-X/edit#gid=0")).toBe(
      "https://docs.google.com/spreadsheets/d/abc_123-X/export?format=csv&gid=0",
    );
    expect(sheetCsvUrl("https://docs.google.com/spreadsheets/d/abc/edit?gid=42")).toBe(
      "https://docs.google.com/spreadsheets/d/abc/export?format=csv&gid=42",
    );
    expect(sheetCsvUrl("https://docs.google.com/spreadsheets/d/abc/edit")).toBe(
      "https://docs.google.com/spreadsheets/d/abc/export?format=csv",
    );
  });

  it("passes other links through and rejects junk", () => {
    expect(sheetCsvUrl("https://example.com/prices.csv")).toBe("https://example.com/prices.csv");
    expect(() => sheetCsvUrl("https://docs.google.com/document/d/abc")).toThrow();
    expect(() => sheetCsvUrl("nope")).toThrow();
  });
});

describe("csvToText", () => {
  it("writes one self-contained line per row", () => {
    const csv = "Item,Price,Notes\nRice,55,\n\"Noodles, instant\",12,spicy\n";
    expect(csvToText(csv)).toBe("Item: Rice; Price: 55\nItem: Noodles, instant; Price: 12; Notes: spicy");
  });

  it("names blank headers and tolerates ragged rows and a BOM", () => {
    expect(csvToText("﻿Name,,Price\nTea,hot,20\nCoffee")).toBe(
      "Name: Tea; Column 2: hot; Price: 20\nName: Coffee",
    );
  });

  it("returns empty text for an empty sheet", () => {
    expect(csvToText("")).toBe("");
  });
});

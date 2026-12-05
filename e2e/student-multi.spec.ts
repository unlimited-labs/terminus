import { expect, test } from "@playwright/test"

import { formatDay, warsawDateTime } from "../src/domain/time.ts"

import { day, dayLabel, exams, login, openBoard, pool } from "./helpers.ts"

test("losowanie przy dwóch zapisach: jeden zapis daje dwa sloty, nie w sąsiednich dniach", async ({
  page,
}) => {
  await page.goto(`/z/${exams().multiRandom}`)
  await expect(page.getByText("Każda osoba zapisuje się na 2 sloty.")).toBeVisible()

  await page.getByRole("button", { name: "Zapisz się" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Numer indeksu").fill("730001")
  await dialog.getByRole("button", { name: "Losuj sloty" }).click()

  await expect(dialog.getByRole("heading", { name: "Twoje sloty" })).toBeVisible()
  await expect(dialog).not.toContainText("brakuje")
  const text = (await dialog.innerText()).toLowerCase()
  const drawn = [22, 23, 24, 25].filter((d) =>
    text.includes(formatDay(warsawDateTime(day(d), "09:00"))),
  )
  expect([
    [22, 24],
    [23, 25],
  ]).toContainEqual(drawn)
})

test("prowadzący ustawia dwa zapisy; wybór slot po slocie, bilet mówi ile brakuje, tablica liczy zapisy", async ({
  page,
}) => {
  await login(page)
  await page.goto(`/zaliczenia/${exams().multiManual}`)
  await page.getByRole("tab", { name: "Ustawienia" }).click()
  await page.getByRole("button", { name: "Zapisy", exact: true }).click()
  await page.getByLabel("Liczba zapisów", { exact: true }).fill("2")
  await page.getByRole("button", { name: "Zapisz", exact: true }).click()
  await expect(page.getByText("Zapisano zmiany.")).toBeVisible()

  await page.goto(`/z/${exams().multiManual}`)
  await expect(page.getByText("Każda osoba zapisuje się na 2 sloty.")).toBeVisible()
  const dialog = page.getByRole("dialog")
  const pick = async (offset: number) => {
    await page
      .getByRole("group", { name: "Dni" })
      .getByRole("button")
      .filter({ hasText: dayLabel(offset) })
      .click()
    await page.getByRole("button", { name: /^09:00.*wolny/ }).click()
    await dialog.getByLabel("Numer indeksu").fill("730002")
    await dialog.getByRole("button", { name: /^Zapisz się na/ }).click()
    await expect(dialog).toContainText("Norbert Nów")
  }

  await pick(22)
  await expect(dialog).toContainText("Do kompletu brakuje Ci jeszcze 1 zapisu.")
  await dialog.getByRole("button", { name: "Zapisz się na kolejny slot" }).click()
  await expect(dialog).toBeHidden()
  await pick(23)
  await expect(dialog).not.toContainText("brakuje")
  await expect(dialog.getByRole("heading", { name: "Twoje sloty" })).toBeVisible()

  await openBoard(page, exams().multiManual)
  await expect(page.getByText(/zapisy 2 \/ 2/)).toBeVisible()
  await expect(pool(page)).not.toContainText("730002")
})

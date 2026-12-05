import { expect, test } from "@playwright/test"

import { exams, login, openBoard } from "./helpers.ts"

test("ręczny przydział: klik w wolny slot, zapis, bilet z wybraną godziną", async ({ page }) => {
  await page.goto(`/z/${exams().manual}`)
  await expect(page.getByRole("heading", { name: "Ręczny E2E" })).toBeVisible()

  await page.getByRole("button", { name: /^09:20.*wolny/ }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText("Wybrany slot")
  await dialog.getByLabel("Numer indeksu").fill("990001")
  await dialog.getByRole("button", { name: /^Zapisz się na/ }).click()

  await expect(dialog).toContainText("Alicja Arbuz")
  await expect(dialog.getByText(/^09:20/).first()).toBeVisible()
})

test("prowadzący zmienia sposób przy otwartej stronie: dane zostają, strona przechodzi na wybór", async ({
  page,
  browser,
}) => {
  await page.goto(`/z/${exams().modeSwitch}`)
  await page.getByRole("button", { name: "Zapisz się" }).click()
  await page.getByLabel("Numer indeksu").fill("990002")

  const admin = await browser.newPage()
  await login(admin)
  await admin.goto(`/zaliczenia/${exams().modeSwitch}`)
  await admin.getByRole("tab", { name: "Ustawienia" }).click()
  await admin.getByRole("button", { name: "Zapisy", exact: true }).click()
  await admin.getByRole("button", { name: "Ręczny" }).click()
  await admin.getByRole("button", { name: "Zapisz", exact: true }).click()
  await expect(admin.getByText("Zapisano zmiany.")).toBeVisible()
  await admin.close()

  // Kanał zmian przełącza otwarty formularz na wybór bez klikania „Losuj slot”.
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("button", { name: "Wybierz slot" })).toBeDisabled()
  await expect(dialog.getByLabel("Numer indeksu")).toHaveValue("990002")
  await expect(dialog).toContainText("Nie wybrano slotu")
})

test("prowadzący wyłącza godziny: student widzi numery slotów, tablica dalej godziny", async ({
  page,
  browser,
}) => {
  const admin = await browser.newPage()
  await login(admin)
  await admin.goto(`/zaliczenia/${exams().noTimes}`)
  await admin.getByRole("tab", { name: "Ustawienia" }).click()
  await admin.getByRole("button", { name: "Dostęp i widoczność" }).click()
  await admin.getByRole("switch", { name: "Pokazuj godziny" }).click()
  await admin.getByRole("button", { name: "Zapisz", exact: true }).click()
  await expect(admin.getByText("Zapisano zmiany.")).toBeVisible()

  await page.goto(`/z/${exams().noTimes}`)
  const board = page.getByRole("region", { name: "Harmonogram" })
  await expect(board).toContainText("Slot 1")
  await expect(board).not.toContainText(/\d{1,2}:\d{2}/)

  // Filtr listy nie przenumerowuje: 8:40 z g2 dalej liczy się jako slot 1.
  await page.getByRole("group", { name: "Lista" }).getByRole("button", { name: "g1" }).click()
  await expect(board).not.toContainText("Slot 1")
  await page.getByRole("button", { name: "slot 3, wolny" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText(/Wybrany slot: .*, slot 3/)
  await dialog.getByLabel("Numer indeksu").fill("990003")
  await dialog.getByRole("button", { name: /^Zapisz się na/ }).click()

  await expect(dialog).toContainText("Celina Cis")
  await expect(dialog).toContainText(/slot\s*3/)
  await expect(dialog).not.toContainText(/\d{1,2}:\d{2}/)

  await openBoard(admin, exams().noTimes)
  await expect(admin.getByText("09:20–09:40")).toBeVisible()
})

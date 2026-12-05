import { createFormHook, createFormHookContexts, revalidateLogic } from "@tanstack/react-form"
import { useHydrated } from "@tanstack/react-router"
import { useId, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import type { z } from "zod"

import { hasManyRosters } from "@/components/roster-choice"
import { Button } from "@/components/ui/button"
import { FieldHelp } from "@/components/field-help"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { firstIssue, resultOk } from "@/messages.pl"

const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts()

const issueMessage = (e: unknown) =>
  typeof e === "object" && e !== null && "message" in e ? String(e.message) : String(e)

function FieldErrors({ id }: { id: string }) {
  const field = useFieldContext<unknown>()
  const errors =
    field.state.meta.isTouched || field.form.state.submissionAttempts > 0
      ? field.state.meta.errors
      : []
  if (errors.length === 0) return null
  return (
    <p id={id} aria-live="polite" className="text-sm text-destructive">
      {errors.map(issueMessage).join(" ")}
    </p>
  )
}

/** Etykieta z [?] i opcjonalnym przyciskiem na końcu wiersza. */
function FieldLabel({
  label,
  help,
  action,
  ...props
}: Omit<React.ComponentProps<typeof Label>, "children"> & {
  label: string
  help?: string
  action?: ReactNode
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Label {...props}>{label}</Label>
      {help && <FieldHelp label={label}>{help}</FieldHelp>}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  )
}

/** Etykieta (z [?] i opcjonalnym przyciskiem obok), kontrolka i komunikat błędu pola `id`. */
function FieldShell({
  id,
  label,
  help,
  action,
  children,
}: {
  id: string
  label: string
  help?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id} label={label} help={help} action={action} />
      {children}
      <FieldErrors id={`${id}-errors`} />
    </div>
  )
}

type TextFieldProps = {
  label: string
  help?: string
  type?: "text" | "email" | "password" | "date" | "time"
  autoComplete?: string
  multiline?: boolean
  inputMode?: "numeric"
  enterKeyHint?: "next" | "done" | "go" | "send"
  /** Błąd spoza walidacji formularza (np. indeks wskazany przez serwer). */
  invalid?: boolean
  /** Przycisk obok etykiety (np. „Usuń” przy osobie w zespole). */
  action?: ReactNode
  className?: string
  autoFocus?: boolean
}

function ShowPassword({ shown, onToggle }: { shown: boolean; onToggle: (shown: boolean) => void }) {
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      aria-pressed={shown}
      onClick={() => onToggle(!shown)}
    >
      Pokaż hasło
    </Button>
  )
}

function TextField({
  label,
  help,
  type = "text",
  autoComplete,
  multiline,
  inputMode,
  enterKeyHint,
  invalid,
  action,
  className,
  autoFocus,
}: TextFieldProps) {
  const field = useFieldContext<string>()
  const id = useId()
  const [shown, setShown] = useState(false)
  const props = {
    id,
    name: field.name,
    value: field.state.value,
    onBlur: field.handleBlur,
    "aria-invalid": invalid || field.state.meta.errors.length > 0 || undefined,
    "aria-describedby": `${id}-errors`,
    className,
    autoFocus,
  }
  return (
    <FieldShell
      id={id}
      label={label}
      help={help}
      action={type === "password" ? <ShowPassword shown={shown} onToggle={setShown} /> : action}
    >
      {multiline ? (
        <Textarea {...props} onChange={(e) => field.handleChange(e.target.value)} />
      ) : (
        <Input
          {...props}
          type={shown ? "text" : type}
          autoComplete={autoComplete}
          inputMode={inputMode}
          enterKeyHint={enterKeyHint}
          onChange={(e) => field.handleChange(e.target.value)}
        />
      )}
    </FieldShell>
  )
}

function NumberField({
  label,
  help,
  min,
  max,
}: {
  label: string
  help?: string
  min?: number
  max?: number
}) {
  const field = useFieldContext<number>()
  const id = useId()
  return (
    <FieldShell id={id} label={label} help={help}>
      <Input
        id={id}
        name={field.name}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={Number.isNaN(field.state.value) ? "" : field.state.value}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.valueAsNumber)}
        aria-invalid={field.state.meta.errors.length > 0 || undefined}
        aria-describedby={`${id}-errors`}
        className="tabular-nums"
      />
    </FieldShell>
  )
}

function ToggleField({
  label,
  help,
  options,
}: {
  label: string
  help?: string
  options: { value: string; label: string }[]
}) {
  const field = useFieldContext<string>()
  const id = useId()
  return (
    <div className="grid gap-1.5">
      <FieldLabel id={id} label={label} help={help} />
      <ToggleGroup
        aria-labelledby={id}
        variant="outline"
        value={[field.state.value]}
        // Kliknięcie wybranej opcji zwraca pustą tablicę; zostaje poprzednia wartość.
        onValueChange={(v) => v[0] && field.handleChange(v[0])}
      >
        {options.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value}>
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

function RosterField({ rosters }: { rosters: { id: string; name: string }[] }) {
  const field = useFieldContext<string>()
  const id = useId()
  if (!hasManyRosters(rosters)) return null
  const options = rosters.map((r) => ({ value: r.id, label: r.name }))
  return (
    <FieldShell id={id} label="Lista">
      <Select
        name={field.name}
        items={options}
        value={field.state.value}
        onValueChange={(value) => field.handleChange(value ?? "")}
      >
        <SelectTrigger
          id={id}
          onBlur={field.handleBlur}
          aria-invalid={field.state.meta.errors.length > 0 || undefined}
          aria-describedby={`${id}-errors`}
          className="h-9 w-full bg-card"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldShell>
  )
}

function CheckboxField({ label }: { label: string }) {
  const field = useFieldContext<boolean>()
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={field.state.value}
        onCheckedChange={(checked) => field.handleChange(checked)}
      />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  )
}

function SwitchField({
  label,
  help,
  disabled,
}: {
  label: string
  help?: string
  disabled?: boolean
}) {
  const field = useFieldContext<boolean>()
  const id = useId()
  return (
    <div className="flex items-center gap-3">
      <Switch
        id={id}
        checked={field.state.value}
        disabled={disabled}
        onCheckedChange={(checked) => field.handleChange(checked)}
      />
      <FieldLabel htmlFor={id} label={label} help={help} />
    </div>
  )
}

/**
 * Po nieudanym wysłaniu fokus idzie do pierwszego błędnego pola (po przerysowaniu z `aria-invalid`);
 * gdy leży w ukrytej części formularza, `onReveal` dostaje tę część, żeby ją pokazać.
 * Przed hydratacją pola są zablokowane: wpisany tekst React by wyczyścił, a wysłany formularz poszedłby
 * natywnie GET-em, z polami (np. hasłem) w adresie.
 */
function Form({
  className,
  onReveal,
  children,
}: {
  className?: string
  onReveal?: (hidden: HTMLElement) => void
  children: React.ReactNode
}) {
  const form = useFormContext()
  const ref = useRef<HTMLFormElement>(null)
  const hydrated = useHydrated()
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={async (e) => {
        e.preventDefault()
        if (form.state.isSubmitting) return
        // Odrzucenie (sieć, wyjątek serwera) pokazała już mutacja; bez catch zostaje nieobsłużony błąd.
        await form.handleSubmit().catch(() => {})
        if (form.state.isValid) return
        requestAnimationFrame(() => {
          const invalid = ref.current?.querySelector('[aria-invalid="true"]')
          if (!(invalid instanceof HTMLElement)) return
          const hidden = invalid.closest("[hidden]")
          if (hidden instanceof HTMLElement) onReveal?.(hidden)
          // Ukrytego pola nie da się sfokusować: czekamy klatkę, aż część się pokaże.
          requestAnimationFrame(() => invalid.focus())
        })
      }}
    >
      <fieldset disabled={!hydrated} className="contents">
        {children}
      </fieldset>
    </form>
  )
}

function SubmitButton({
  children,
  disabled,
  className,
  size,
}: {
  children: React.ReactNode
  disabled?: boolean
  className?: string
  size?: React.ComponentProps<typeof Button>["size"]
}) {
  const form = useFormContext()
  return (
    <form.Subscribe selector={(s) => s.isSubmitting}>
      {(isSubmitting) => (
        <Button type="submit" disabled={isSubmitting || disabled} className={className} size={size}>
          {children}
        </Button>
      )}
    </form.Subscribe>
  )
}

export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: {
    TextField,
    NumberField,
    ToggleField,
    RosterField,
    CheckboxField,
    SwitchField,
  },
  formComponents: { Form, SubmitButton },
})

/** Walidacja przy pierwszym wysłaniu, potem przy każdej zmianie — poprawione pole od razu traci błąd. */
export const submitThenChange = <T,>(schema: T) => ({
  validationLogic: revalidateLogic(),
  validators: { onDynamic: schema },
})

/** Dane po schemacie albo `null` i pierwszy błąd w toaście. */
export function parseOrToast<S extends z.ZodType>(schema: S, value: unknown): z.output<S> | null {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  toast.error(firstIssue(parsed.error))
  return null
}

/**
 * Walidacja i wysyłka formularza jednym schematem — do rozłożenia w `useAppForm({ defaultValues, ...schemaSubmit(...) })`.
 * `prepare` poprawia wartości przed wysłaniem (np. lista usunięta w innej karcie); jeśli po nim schemat
 * odrzuca dane, komunikat idzie do toastu zamiast wyjątku. `resetOnOk` czyści formularz po `{ ok: true }`.
 */
export function schemaSubmit<In, Out>(
  schema: z.ZodType<Out, In>,
  submit: (data: Out) => Promise<unknown>,
  { prepare, resetOnOk }: { prepare?: (value: In) => In; resetOnOk?: boolean } = {},
) {
  return {
    ...submitThenChange(schema),
    onSubmit: async ({ value, formApi }: { value: In; formApi: { reset: () => void } }) => {
      const data = parseOrToast(schema, prepare ? prepare(value) : value)
      if (data === null) return
      const result = await submit(data)
      if (resetOnOk && resultOk(result) === true) formApi.reset()
    },
  }
}

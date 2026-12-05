import {
  CalendarClock,
  Eye,
  FileText,
  ListPlus,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react"
import { useState } from "react"

import type { ExamValues } from "@/components/exam-form-values"
import { FieldHelp } from "@/components/field-help"
import { schemaSubmit, useAppForm } from "@/components/form"
import { Notice } from "@/components/notice"
import {
  ENROLLMENTS_PER_STUDENT_MAX,
  EXAM_FIELDS_MAX,
  SLOT_MINUTES_MAX,
  TEAM_SIZE_MAX,
} from "@/domain/limits"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { EMAIL_LOGIN_UNCONFIGURED, EXAM_SETTINGS as T } from "@/messages.pl"
import { examFormSchema } from "@/schemas/exam"

type Section = { label: string; help?: string; icon: LucideIcon }

const SECTIONS = {
  ogolne: { label: "Ogólne", icon: FileText },
  zapisy: { label: "Zapisy", icon: Users },
  start: { ...T.opens, icon: CalendarClock },
  dostep: { label: "Dostęp i widoczność", icon: Eye },
  pola: { ...T.fields, icon: ListPlus },
} satisfies Record<string, Section>

type SectionKey = keyof typeof SECTIONS

const isSectionKey = (key: string | undefined): key is SectionKey =>
  key !== undefined && Object.hasOwn(SECTIONS, key)

const SECTION_KEYS = Object.keys(SECTIONS).filter(isSectionKey)

export function ExamForm({
  defaultValues,
  submitLabel,
  emailLoginAvailable,
  onSubmit,
  resetOnOk,
}: {
  defaultValues: ExamValues
  submitLabel: string
  /** Podane = pokazuje opcję logowania mailem; `false` = serwer nie ma poczty. */
  emailLoginAvailable?: boolean
  onSubmit: (values: ExamValues) => Promise<unknown>
  /** Po `{ ok: true }` formularz wraca do `defaultValues` i znów bierze świeże dane. */
  resetOnOk?: boolean
}) {
  const [section, setSection] = useState<SectionKey>("ogolne")
  const form = useAppForm({
    defaultValues,
    ...schemaSubmit(examFormSchema, onSubmit, { resetOnOk }),
  })
  const current: Section = SECTIONS[section]
  const pane = (key: SectionKey) => ({ hidden: section !== key, "data-section": key })
  return (
    <form.AppForm>
      <form.Form
        className="grid gap-6 md:grid-cols-[13rem_1fr]"
        onReveal={(hidden) => {
          const key = hidden.dataset.section
          if (isSectionKey(key)) setSection(key)
        }}
      >
        <nav aria-label="Sekcje ustawień" className="flex gap-1 overflow-x-auto md:flex-col">
          {SECTION_KEYS.map((key) => {
            const { label, icon: Icon } = SECTIONS[key]
            return (
              <button
                key={key}
                type="button"
                aria-current={key === section ? "page" : undefined}
                onClick={() => setSection(key)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
              >
                <Icon className="size-4" />
                {label}
              </button>
            )
          })}
        </nav>

        <Card className="self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5 text-xl font-extrabold">
              {current.label}
              {current.help && <FieldHelp label={current.label}>{current.help}</FieldHelp>}
            </CardTitle>
            <CardAction>
              <form.SubmitButton>{submitLabel}</form.SubmitButton>
            </CardAction>
          </CardHeader>
          <CardContent className="grid gap-6">
            <div {...pane("ogolne")} className="grid gap-5">
              <form.AppField name="name">
                {(field) => <field.TextField {...T.name} />}
              </form.AppField>
              <form.AppField name="description">
                {(field) => <field.TextField {...T.description} multiline />}
              </form.AppField>
            </div>

            <div {...pane("zapisy")} className="grid gap-6">
              <form.AppField name="assignmentMode">
                {(field) => (
                  <field.ToggleField
                    {...T.mode}
                    options={[
                      { value: "RANDOM", label: "Losowy" },
                      { value: "MANUAL", label: "Ręczny" },
                    ]}
                  />
                )}
              </form.AppField>
              <div className="grid gap-5 sm:grid-cols-3">
                <form.AppField name="defaultSlotMinutes">
                  {(field) => (
                    <field.NumberField {...T.slotMinutes} min={1} max={SLOT_MINUTES_MAX} />
                  )}
                </form.AppField>
                <form.AppField name="maxTeamSize">
                  {(field) => <field.NumberField {...T.teamSize} min={1} max={TEAM_SIZE_MAX} />}
                </form.AppField>
                <form.AppField name="enrollmentsPerStudent">
                  {(field) => (
                    <field.NumberField
                      {...T.perStudent}
                      min={1}
                      max={ENROLLMENTS_PER_STUDENT_MAX}
                    />
                  )}
                </form.AppField>
              </div>
            </div>

            <div {...pane("start")} className="grid gap-4 sm:grid-cols-2">
              <form.AppField name="opensDate">
                {(field) => <field.TextField label="Data" type="date" />}
              </form.AppField>
              <form.AppField name="opensTime">
                {(field) => <field.TextField label="Godzina" type="time" />}
              </form.AppField>
            </div>

            <div {...pane("dostep")} className="grid gap-4">
              {emailLoginAvailable !== undefined && (
                <form.AppField name="requireEmailLogin">
                  {(field) => (
                    <div className="grid gap-2">
                      <field.SwitchField
                        {...T.emailLogin}
                        disabled={!emailLoginAvailable && !field.state.value}
                      />
                      {!emailLoginAvailable &&
                        (field.state.value ? (
                          <Notice tone="error">
                            Poczta niedostępna: studenci nie wejdą. Wyłącz opcję, żeby otworzyć
                            zapisy.
                          </Notice>
                        ) : (
                          <Notice tone="info" role="status">
                            {EMAIL_LOGIN_UNCONFIGURED}
                          </Notice>
                        ))}
                    </div>
                  )}
                </form.AppField>
              )}
              <form.AppField name="showSlotTimes">
                {(field) => <field.SwitchField {...T.slotTimes} />}
              </form.AppField>
              <form.AppField name="showEnrolledAt">
                {(field) => <field.SwitchField {...T.enrolledAt} />}
              </form.AppField>
            </div>

            <form.Field name="fields" mode="array">
              {(list) => (
                <div {...pane("pola")} className="grid gap-3">
                  {list.state.value.map((item, i) => (
                    <div key={item.id} className="flex flex-wrap items-start gap-3">
                      <div className="min-w-48 flex-1">
                        <form.AppField name={`fields[${i}].label`}>
                          {(f) => <f.TextField label={`Pole ${i + 1}`} />}
                        </form.AppField>
                      </div>
                      <div className="flex items-center gap-4 pt-7">
                        <form.AppField name={`fields[${i}].required`}>
                          {(f) => <f.CheckboxField label="wymagane" />}
                        </form.AppField>
                        <form.AppField name={`fields[${i}].public`}>
                          {(f) => <f.CheckboxField label="pokazuj uczestnikom" />}
                        </form.AppField>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Usuń pole ${i + 1}`}
                          onClick={() => list.removeValue(i)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  ))}
                  {list.state.value.length < EXAM_FIELDS_MAX && (
                    <div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          list.pushValue({
                            id: crypto.randomUUID().slice(0, 8),
                            label: "",
                            required: false,
                            public: false,
                          })
                        }
                      >
                        Dodaj pole
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </form.Field>
          </CardContent>
        </Card>
      </form.Form>
    </form.AppForm>
  )
}

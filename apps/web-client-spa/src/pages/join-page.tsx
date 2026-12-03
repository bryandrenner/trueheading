import { Button } from '@bryandrenner/ui/components/button'
import { Checkbox } from '@bryandrenner/ui/components/checkbox'
import { TextField } from '@bryandrenner/ui/components/text-field'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Form } from 'react-aria-components'
import { type IntlShape, useIntl } from 'react-intl'
import { internalApi } from '../internal-api.ts'
import { joinQuery, type JoinStatus } from '../join-query.ts'
import { meQuery } from '../me-query.ts'
import { attempt, type Problem, problemMessage } from '../problem.ts'
import { PRODUCT_NAME } from '../product.ts'

// The field names are the API's, so that its validation errors land on the fields. A
// checked box submits its document's version, which is what accepting it means.
const DISPLAY_NAME = 'displayName'
const ATTESTS_MINIMUM_AGE = 'attestsMinimumAge'
const TERMS_VERSION = 'termsVersion'
const PRIVACY_POLICY_VERSION = 'privacyPolicyVersion'

// What the API's `displayName` holds at most, as `DisplayName.MaxLength` says.
const DISPLAY_NAME_MAX_LENGTH = 100

/**
 * The join step, which a signed-in user sees until they've joined, and whenever a newer
 * version of the terms or the privacy policy awaits their acceptance, when it asks for
 * that alone.
 */
export function JoinPage({ status }: { status: JoinStatus }) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  async function submit(form: HTMLFormElement) {
    const values = new FormData(form)
    setPending(true)
    const result = await attempt(() =>
      status.joined
        ? internalApi.POST('/internal/legal-acceptances', {
            body: {
              termsVersion: optionalValue(values, TERMS_VERSION),
              privacyPolicyVersion: optionalValue(
                values,
                PRIVACY_POLICY_VERSION,
              ),
            },
          })
        : internalApi.POST('/internal/join', {
            body: {
              displayName: optionalValue(values, DISPLAY_NAME) ?? '',
              attestsMinimumAge: values.has(ATTESTS_MINIMUM_AGE),
              termsVersion: optionalValue(values, TERMS_VERSION),
              privacyPolicyVersion: optionalValue(
                values,
                PRIVACY_POLICY_VERSION,
              ),
            },
          }),
    )
    setPending(false)
    setProblem(result.ok ? undefined : result.problem)

    // Once joined, the gate shows the product. When the documents changed, or the user
    // isn't who this page thought, it shows what joining asks now.
    if (
      result.ok ||
      result.problem.code === 'legalDocumentsChanged' ||
      result.problem.code === 'joinRequired'
    ) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: joinQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: meQuery.queryKey }),
      ])
    }
  }

  const termsPending = !status.terms.accepted
  const privacyPolicyPending = !status.privacyPolicy.accepted

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {status.joined
          ? intl.formatMessage({
              id: 'join.updated.heading',
              defaultMessage: 'We’ve updated our terms',
            })
          : intl.formatMessage(
              {
                id: 'join.heading',
                defaultMessage: 'Join {productName}',
              },
              { productName: PRODUCT_NAME },
            )}
      </h1>
      <p>
        {status.joined
          ? intl.formatMessage({
              id: 'join.updated.intro',
              defaultMessage:
                'Before you continue, please read what’s changed, and accept it.',
            })
          : intl.formatMessage({
              id: 'join.intro',
              defaultMessage:
                'Tell us what to call you, and agree to a few things, and you’re in.',
            })}
      </p>
      <Form
        className="flex w-full max-w-sm flex-col items-start gap-6"
        validationErrors={fieldErrors(intl, status, problem)}
        onSubmit={(event) => {
          event.preventDefault()
          void submit(event.currentTarget)
        }}
      >
        {status.joined ? null : (
          <>
            <TextField
              name={DISPLAY_NAME}
              autoComplete="name"
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              isRequired
              label={intl.formatMessage({
                id: 'join.displayName.label',
                defaultMessage: 'Your name',
              })}
              description={intl.formatMessage({
                id: 'join.displayName.description',
                defaultMessage: 'What we’ll call you.',
              })}
            />
            <Checkbox
              name={ATTESTS_MINIMUM_AGE}
              isRequired
              label={intl.formatMessage(
                {
                  id: 'join.attestsMinimumAge.label',
                  defaultMessage: 'I’m at least {minimumAge} years old',
                },
                { minimumAge: status.minimumAge },
              )}
              errorMessage={attestationRequired(intl, status)}
            />
          </>
        )}
        {termsPending ? (
          <LegalDocumentField
            name={TERMS_VERSION}
            version={status.terms.version}
            url={status.terms.url}
            label={intl.formatMessage({
              id: 'join.terms.label',
              defaultMessage: 'I accept the terms of service',
            })}
            link={intl.formatMessage({
              id: 'join.terms.link',
              defaultMessage: 'Read the terms of service',
            })}
            errorMessage={termsRequired(intl)}
          />
        ) : null}
        {privacyPolicyPending ? (
          <LegalDocumentField
            name={PRIVACY_POLICY_VERSION}
            version={status.privacyPolicy.version}
            url={status.privacyPolicy.url}
            label={intl.formatMessage({
              id: 'join.privacyPolicy.label',
              defaultMessage: 'I accept the privacy policy',
            })}
            link={intl.formatMessage({
              id: 'join.privacyPolicy.link',
              defaultMessage: 'Read the privacy policy',
            })}
            errorMessage={privacyPolicyRequired(intl)}
          />
        ) : null}
        {problem === undefined || problem.errors !== undefined ? null : (
          <p role="alert" className="text-sm text-destructive">
            {problemMessage(intl, problem)}
          </p>
        )}
        <Button type="submit" isPending={isPending}>
          {status.joined
            ? intl.formatMessage({
                id: 'join.updated.submit',
                defaultMessage: 'Continue',
              })
            : intl.formatMessage({
                id: 'join.submit',
                defaultMessage: 'Join',
              })}
        </Button>
      </Form>
    </main>
  )
}

/** A box to accept a document, which submits its version, and a link to read it. */
function LegalDocumentField({
  name,
  version,
  url,
  label,
  link,
  errorMessage,
}: {
  name: string
  version: string
  url: string
  label: string
  link: string
  errorMessage: string
}) {
  const intl = useIntl()

  return (
    <div className="flex flex-col gap-2">
      <Checkbox
        name={name}
        value={version}
        isRequired
        label={label}
        errorMessage={errorMessage}
      />
      <p className="ps-6 text-sm">
        {intl.formatMessage(
          {
            id: 'join.legalDocument.link',
            defaultMessage: '<link>{text}</link> (opens in a new tab)',
          },
          {
            text: link,
            link: (chunks) => (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                {chunks}
              </a>
            ),
          },
        )}
      </p>
    </div>
  )
}

// The API's validation errors, by field, in words the user's language can carry, rather
// than the API's English.
function fieldErrors(
  intl: IntlShape,
  status: JoinStatus,
  problem: Problem | undefined,
): Record<string, string> {
  const errors = problem?.errors ?? {}
  const messages: Record<string, string> = {}
  if (errors[DISPLAY_NAME] !== undefined) {
    messages[DISPLAY_NAME] = intl.formatMessage(
      {
        id: 'join.displayName.invalid',
        defaultMessage:
          'Enter a name of 1 to {maxLength} characters, on one line.',
      },
      { maxLength: DISPLAY_NAME_MAX_LENGTH },
    )
  }
  if (errors[ATTESTS_MINIMUM_AGE] !== undefined) {
    messages[ATTESTS_MINIMUM_AGE] = attestationRequired(intl, status)
  }
  if (errors[TERMS_VERSION] !== undefined) {
    messages[TERMS_VERSION] = termsRequired(intl)
  }
  if (errors[PRIVACY_POLICY_VERSION] !== undefined) {
    messages[PRIVACY_POLICY_VERSION] = privacyPolicyRequired(intl)
  }
  return messages
}

function attestationRequired(intl: IntlShape, status: JoinStatus): string {
  return intl.formatMessage(
    {
      id: 'join.attestsMinimumAge.required',
      defaultMessage: 'You must be at least {minimumAge} to use {productName}.',
    },
    { minimumAge: status.minimumAge, productName: PRODUCT_NAME },
  )
}

function termsRequired(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'join.terms.required',
    defaultMessage: 'Accept the terms of service to continue.',
  })
}

function privacyPolicyRequired(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'join.privacyPolicy.required',
    defaultMessage: 'Accept the privacy policy to continue.',
  })
}

// A field's value, as the form submits it, or `null` for a box that isn't checked.
function optionalValue(values: FormData, name: string): string | null {
  const value = values.get(name)
  return typeof value === 'string' ? value : null
}

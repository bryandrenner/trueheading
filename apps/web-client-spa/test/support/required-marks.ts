/**
 * The labels within `container` whose red asterisk shows, which ui's `Label` shows only on
 * a required field. The asterisk is only for sighted users, so it has no role or name to
 * find it by: this looks at what's shown.
 */
export function labelsMarkedRequired(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-slot="label"]')]
    .filter(
      (label) =>
        label
          .querySelector('[data-slot="label-required"]')
          ?.checkVisibility() === true,
    )
    .map((label) => label.textContent.replace(/\*$/, ''))
}

/**
 * The note that says what the asterisks mean, if it shows. Like them, it's only for
 * sighted users, so it has no role or name to find it by.
 */
export function requiredFieldsNote(container: HTMLElement): string | undefined {
  const note = container.querySelector('[data-slot="required-fields-note"]')
  return note?.checkVisibility() === true ? note.textContent : undefined
}

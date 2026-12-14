import { Link } from '@bryandrenner/ui/components/link'
import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { joinQuery } from '../account/join-query.ts'
import { COPYRIGHT_HOLDER, PRODUCT_NAME } from '../product.ts'

/**
 * What ends every page in the app shell: the copyright, and links to the terms, the
 * privacy policy, and the product's homepage, each in a new tab, as the join step's are.
 * Their URLs differ by environment, so they come from the join status, which the join
 * gate around every page already has, so the footer makes no request of its own. Until
 * it has the status, such as while it loads, the footer shows the copyright alone.
 */
export function WebClientFooter() {
  const intl = useIntl()
  const status = useQuery(joinQuery)

  return (
    <>
      <p>
        {intl.formatMessage(
          {
            id: 'shell.footer.copyright',
            defaultMessage: '© {year} {holder}',
          },
          {
            // As a date's year, in the browser's time zone, rather than as a number,
            // which would be grouped, as in "2,026".
            year: intl.formatDate(new Date(), { year: 'numeric' }),
            holder: COPYRIGHT_HOLDER,
          },
        )}
      </p>
      {status.data === undefined ? null : (
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          <FooterLink href={status.data.terms.url}>
            {intl.formatMessage({
              id: 'shell.footer.terms',
              defaultMessage: 'Terms',
            })}
          </FooterLink>
          <FooterLink href={status.data.privacyPolicy.url}>
            {intl.formatMessage({
              id: 'shell.footer.privacy',
              defaultMessage: 'Privacy',
            })}
          </FooterLink>
          <FooterLink href={status.data.homepageUrl}>
            {intl.formatMessage(
              {
                id: 'shell.footer.homepage',
                defaultMessage: '{productName} website',
              },
              { productName: PRODUCT_NAME },
            )}
          </FooterLink>
        </ul>
      )}
    </>
  )
}

// A link that opens in a new tab, which its name says to assistive technology, while
// the footer's few words say it to no one else.
function FooterLink({ href, children }: { href: string; children: string }) {
  const intl = useIntl()

  return (
    <li>
      <Link href={href} target="_blank" rel="noopener noreferrer">
        {children}{' '}
        <span className="sr-only">
          {intl.formatMessage({
            id: 'shell.footer.opensInNewTab',
            defaultMessage: '(opens in a new tab)',
          })}
        </span>
      </Link>
    </li>
  )
}

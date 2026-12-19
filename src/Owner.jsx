import React, { useState } from 'react'
import {
  Menu,
  X,
  History,
  Settings,
  Layers,
  Bookmark,
  BookOpen,
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  MapPin,
  ChevronDown,
  ChevronRight,
  Plus,
  Minus,
  SlidersHorizontal,
  View,
  SquarePen,
  CornerDownRight,
  Ellipsis,
  Coffee,
  ShoppingBasket,
  Map as MapIcon,
} from 'lucide-react'
import { bi } from './auditModel'
import { t, num, metres, iso } from './i18n'
import { formatRadius } from './units'
import { featureName } from './Criteria'
import { Reply } from './Chat'
import { SentFiles } from './Attachments'
import { Workflows } from './Workflow'
import { answerActions } from './answerActions'
import { useSiteShape } from './siteShape'
import { SiteName, PlaceLabel } from './siteName'
import {
  Facts,
  unverifiedText,
  tradeoffLines,
  evidenceLabel,
  stabilityText,
  premisesTypeText,
  occupancyText,
  zoningText,
  orderingText,
  areaLimitText,
} from './Premises'

// A small two-ink Vancouver skyline for the empty conversation.
function Vancouver() {
  return (
    <svg
      className="harbour"
      viewBox="0 0 360 148"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="237" cy="48" r="31" fill="#e9a45f" />
      <path
        d="M0 96 20 79 39 75 76 38 89 47 104 28 113 39 133 13 166 48 178 44 214 72 241 55 252 64 280 41 300 62 320 50 360 79V120H0Z"
        fill="#d7e4dc"
      />
      <path
        d="m77 38 11 10-9-4-13 14zm27-10 8 11-8-5-9 11zm29-15 29 32-22-16-3 8-6-11-18 19zm147 28 16 17-16-11-14 12z"
        fill="#fffdf8"
      />
      <path
        d="m0 98 41-19 20 4 33-20 15 6 29-17 42 24 24-6 32 11 53-19 20 10 34-7 17 8v48H0"
        fill="#94b6a7"
      />
      <g fill="#568877">
        {Array.from({ length: 78 }, (_, i) => {
          const x = i * 4.7,
            y = 80 + Math.sin(i * 0.25) * 4 + Math.cos(i * 7) * 3
          return <path key={i} d={`M${x} ${y}l-4 16h8z`} />
        })}
      </g>
      <path d="M0 92h360v33H0Z" fill="#568877" />
      <g fill="#235e55">
        {Array.from({ length: 23 }, (_, i) => {
          const x = 95 + i * 9,
            y = 68 + Math.floor(32 * (0.5 + Math.sin(i * 13) * 0.5))
          return (
            <g key={i}>
              <path d={`M${x} ${y}h8v${114 - y}h-8Z`} />
              <path
                stroke="#accabd"
                strokeWidth="1.2"
                strokeDasharray="1.2 3"
                d={`M${x + 2} ${y + 3}v27m3-27v27`}
              />
            </g>
          )
        })}
      </g>
      <path
        d="M159 110V57h3V48h9v62h14V73h3V59h11v51m18 0V78h-3l-5-5v-3h19v3l-5 5v32m32 0V60h9v50"
        fill="#154d47"
      />
      <path
        d="M162 61v39m4-46v46m25-37v31m4-31v29m62-27v32"
        stroke="#76a399"
        strokeDasharray="2 3"
      />
      <path
        d="M218 70v-8M0 99q62-5 149 1M35 107V57m5 50V57m50 48V70m4 35V70M34 62h7m48 11h6"
        stroke="#164d45"
        strokeWidth="2"
      />
      <path
        d="M0 88Q27 80 37 59q25 60 55 13 12 16 42 26M37 70h3m-4 10h4"
        stroke="#164d45"
      />
      <path
        d="M0 103q25-2 49 6t65-4l9-8 6 7 13-3 15 4 25-6 23 5 15-4 21 4 23-7 18 6 39-10 39 2v19H0Z"
        fill="#164d45"
      />
      <path d="M0 114h360v25H0Z" fill="#e5ede4" />
      <path
        d="M0 115h360m-331 4h51m-25 5h69m14-5h89m-109 10h50m47-4h99m-23-6h79m-113 13h58m-269 3h47"
        stroke="#83aa99"
        strokeWidth="1.4"
      />
      <path
        d="M185 118h47m-63 4h31m-6 5h31m-11 7h-27"
        stroke="#dca067"
        strokeWidth="2.2"
      />
      <g fill="#103f38">
        {[0, 9, 19, 28, 318, 329, 341, 352, 360].map((x, i) => (
          <path
            key={x}
            transform={`translate(${x} 118) scale(${0.56 + (i % 3) * 0.22})`}
            d="M-1 0v-8h-14l9-16h-6l8-15h-5l9-24 9 24H4l8 15H6l9 16H1v8z"
          />
        ))}
      </g>
    </svg>
  )
}
export function Wordmark() {
  return (
    <div className="atlas-logo">
      <svg
        width="31"
        height="31"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        <rect x="1" y="1" width="30" height="30" rx="10" fill="#145548" />
        <path d="M7 23 14 7l3 8 7-5-6 15-3-8Z" fill="#fffef6" />
        <circle cx="22" cy="7" r="2" fill="#ffbe75" />
      </svg>
      Sitewise
    </div>
  )
}
export function WorkspaceBar({
  menu,
  toggle,
  language,
  city,
  open,
  reset,
  analyst,
  switchMode,
  busy,
  history,
  hasChat,
}) {
  const action = (fn) => () => {
    toggle('')
    fn()
  }
  return (
    <div className="atlas-head">
      <Wordmark />
      <div className="atlas-nav">
        {language}
        {hasChat && (
          <button
            className="new-chat"
            aria-label={analyst ? t('Reset analysis') : t('Start a new chat')}
            title={t('Start a new chat')}
            disabled={busy}
            onClick={() => reset()}
          >
            <SquarePen size={18} />
          </button>
        )}
        <div className="selector">
          <button
            className="atlas-menu-toggle"
            aria-label={bi('Menu', 'القائمة')}
            aria-expanded={menu === 'owner'}
            onClick={() => toggle('owner')}
          >
            {menu === 'owner' ? <X size={19} /> : <Menu size={20} />}
          </button>
          {menu === 'owner' && (
            <div className="atlas-menu">
              {city}
              {[
                [History, 'Chat history', 'history'],
                [Bookmark, 'Saved', 'saved'],
                [Settings, 'Settings', 'settings'],
                [BookOpen, 'Project guide', 'guide'],
              ].map(([Icon, label, id]) => (
                <button
                  key={id}
                  aria-label={t(label)}
                  disabled={id === 'history' && (!history || busy)}
                  onClick={action(() => open(id))}
                >
                  <Icon size={17} />
                  {t(label)}
                </button>
              ))}
              <button onClick={action(switchMode)}>
                <Layers size={17} />
                {analyst ? t('Business owner') : t('GIS analyst')}
                <ArrowUpRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
export function Start({ start, chat, area, analyst }) {
  return (
    <section className="atlas-start">
      <Vancouver />
      <div className="atlas-kicker">
        <MapPin size={14} />
        {area}
        {analyst && ' · ' + t('GIS analyst')}
      </div>
      <h1>{bi('Where should you open?', 'وين تفتح مشروعك؟')}</h1>
      <p>
        {chat
          ? bi(
              'Tell me what you want to open. I’ll find a few places and explain why they fit.',
              'احكيلي شو بدك تفتح، وبقترح عليك أماكن وبوضح ليش ممكن تناسبك.',
            )
          : bi(
              'Try a sample search while chat is offline.',
              'جرّب بحثًا جاهزًا لحين عودة المحادثة.',
            )}
      </p>
      <div className="ideas">
        {[
          [
            Coffee,
            bi('A café near a university', 'مقهى قريب من جامعة'),
            {
              business: 'Coffee shop',
              distances: [
                { target: 'place', category: 'university', relation: 'near' },
              ],
            },
          ],
          [
            ShoppingBasket,
            bi('A supermarket near homes', 'سوبرماركت قريب من البيوت'),
            {
              business: 'Supermarket',
              distances: [{ target: 'residential building', relation: 'near' }],
            },
          ],
        ].map(([Icon, title, config]) => (
          <button
            key={title}
            onClick={() => start(title, chat ? null : config)}
          >
            <Icon size={17} />
            {title}
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
    </section>
  )
}
export function OwnerTurn({ turn, restore, live, busy, latest, showing }) {
  const actions = live
    ? []
    : answerActions(turn).filter((a) => a.type !== 'trace')
  const primary =
    actions.find(
      (a) => a.type === 'map' || a.type === 'compare' || a.type === 'evidence',
    ) ?? actions[0]
  return (
    <section className={'turn atlas-turn' + (live ? ' pending' : '')}>
      {turn.question ? (
        <div className="question" dir="auto">
          {turn.reference && (
            <small className="asked-place">
              <MapPin size={12} />
              <PlaceLabel reference={turn.reference} />
            </small>
          )}
          <SentFiles files={turn.files} />
          <span className="question-text">{turn.question}</span>
        </div>
      ) : (
        <small>{t('Updated results')}</small>
      )}
      {live && !turn.reply && (
        <div role="status" className="atlas-wait">
          <i />
          {turn.files?.length
            ? t('Reading attachments')
            : turn.trace.length
              ? bi('Checking the map…', 'أراجع الخريطة…')
              : bi('Thinking…', 'لحظة…')}
        </div>
      )}
      {turn.reply && (
        <div className={'atlas-reply' + (live ? ' streaming' : '')}>
          <Reply content={turn.reply} />
        </div>
      )}
      <Workflows turn={turn} analyst={false} />
      {/* A turn without its own map action offers to restore its shortlist,
          unless that shortlist and its layers are already on the map. */}
      {!live && (primary || (!latest && !showing)) && (
        <div className="atlas-links">
          <button disabled={busy} onClick={() => restore(turn, null, primary)}>
            <CornerDownRight size={14} />
            {primary?.title ?? t('Restore map')}
          </button>
          {actions.length > 1 && (
            <details>
              <summary aria-label={bi('More actions', 'خيارات إضافية')}>
                <Ellipsis size={16} />
              </summary>
              {actions
                .filter((a) => a !== primary)
                .map((a, i) => (
                  <button key={i} onClick={() => restore(turn, null, a)}>
                    {a.title}
                  </button>
                ))}
            </details>
          )}
        </div>
      )}
    </section>
  )
}
export function Choices({
  analysis,
  focusSite,
  patch,
  open,
  hot,
  collapsed,
  traffic,
  memory = {},
}) {
  // The list keeps how it was opened while a place summary covers it.
  const [all, showAll] = useState(!!memory.all)
  const [options, setOptions] = useState(false)
  const [unfold, showUnfold] = useState(!!memory.unfold)
  const setAll = (v) => showAll((memory.all = v))
  const setUnfold = (v) => showUnfold((memory.unfold = v))
  const { results, config: c } = analysis
  if (collapsed && !unfold)
    return (
      <button className="atlas-subtle" onClick={() => setUnfold(true)}>
        <MapIcon size={15} />
        {t('Show shortlist')}
      </button>
    )
  if (!results.length)
    return (
      <div className="atlas-empty">
        {t('No sites match these filters.')}{' '}
        <button onClick={() => open('filters')}>{t('Adjust filters')}</button>
      </div>
    )
  return (
    <section className="atlas-list results">
      <div className="atlas-list-head">
        <h2>{bi('Places to explore', 'أماكن مقترحة')}</h2>
        <button
          aria-label={bi('Search options', 'خيارات البحث')}
          aria-expanded={options}
          onClick={() => setOptions(!options)}
        >
          <SlidersHorizontal size={16} />
        </button>
      </div>
      {options && (
        <div className="atlas-options">
          <button onClick={() => open('filters')}>{t('Filters')}</button>
          <button onClick={() => open('compare')}>{t('Compare')}</button>
          <button onClick={traffic}>{t('Traffic')}</button>
          {c.bounds && (
            <button onClick={() => patch({ bounds: null })}>
              {t('Clear map boundary')}
            </button>
          )}
        </div>
      )}
      {(all ? results : results.slice(0, 3)).map((s, i) => (
        <button
          key={s.id}
          className="atlas-result"
          data-site-id={s.id}
          onMouseEnter={() => hot(s.id)}
          onMouseLeave={() => hot('')}
          onClick={() => focusSite(s)}
        >
          <span>{i + 1}</span>
          <div>
            <strong>
              <SiteName site={s} sites={results} />
            </strong>
            <small>
              <bdi>{s.area}</bdi> ·{' '}
              {s.mode === 'lease'
                ? s.status === 'Vacant UC'
                  ? t('Under construction')
                  : bi('Existing space', 'محل قائم')
                : s.traits?.occupancy === 'potentiallyVacant'
                  ? t('Potentially vacant land')
                  : bi('Land', 'أرض')}
              {s.traits?.type === 'shoppingCentre'
                ? ' · ' + t('Shopping centre')
                : s.traits?.type === 'street'
                  ? ' · ' + t('Street-facing')
                  : ''}
              {s.requirements === 'unknown'
                ? ' · ' + t('Unconfirmed needs')
                : s.unverified?.length > 0 && ' · ' + t('Inferred needs')}
            </small>
          </div>
          <ChevronRight size={17} />
        </button>
      ))}
      {orderingText(analysis) && (
        <p className="atlas-order-note">{orderingText(analysis)}</p>
      )}
      {(all || results.length <= 3) &&
        (analysis.areas?.results?.length > 0 ||
          analysis.areas?.suppressed?.length > 0) && (
          <details className="atlas-areas">
            <summary>{t('Areas worth a look')}</summary>
            <p>
              {t(
                'Outlined on the map with dashed squares. These are 250 m areas that score well for this business, not available premises.',
              )}
            </p>
            {areaLimitText(analysis.areas) && (
              <p className="area-limits">{areaLimitText(analysis.areas)}</p>
            )}
            {analysis.areas.results.map((a) => (
              <p key={a.id}>
                <bdi>{a.area}</bdi> · {t('{score} / 100', { score: a.score })}
              </p>
            ))}
          </details>
        )}
      <div className="atlas-paging">
        {results.length > 3 && (
          <button onClick={() => setAll(!all)}>
            {all
              ? t('Show less')
              : bi(
                  'Show all ' + results.length + ' places',
                  'عرض كل المواقع (' + results.length + ')',
                )}
            <ChevronDown size={14} />
          </button>
        )}
        {(all || results.length <= 3) && (
          <>
            {c.offset > 0 && (
              <button
                onClick={() =>
                  patch({ offset: Math.max(0, c.offset - c.limit) })
                }
              >
                {t('Previous sites')}
              </button>
            )}
            {analysis.hasMore && (
              <button
                onClick={() => patch({ offset: (c.offset || 0) + c.limit })}
              >
                {t('Next sites')}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
export function Brief({
  site: s,
  config,
  back,
  bookmark,
  more,
  panorama,
  rank,
  sites,
  select,
  meta,
}) {
  const boundary = useSiteShape(s)
  const radius = formatRadius(s.radius ?? config.radius)
  const perks = [],
    checks = []
  const existing = s.mode === 'lease'
  const conflict = s.premises?.sameAddress?.some(
    (a) => a.relation === 'same unit conflict',
  )
  // A distance preference can be a compromise, even at the top of the list.
  // Keep the measurements neutral and put requested criteria first.
  const requested = (s.proximity ?? []).slice(0, 2).map((hit) => {
    const label = featureName(hit.target).toLowerCase()
    const named =
      hit.name && hit.name !== hit.target && !/^[A-Z]{1,5}-?\d/.test(hit.name)
    return t('{n} m to {name}', {
      n: hit.metres,
      name: named ? label + ' · ' + iso(hit.name) : label,
    })
  })
  if (s.competition === 0 && s.nearestRival)
    perks.push(
      bi(
        'No matching competitors mapped within ' + radius + '.',
        'لا يظهر منافس مشابه ضمن ' + radius + '.',
      ),
    )
  if (s.transit <= 500)
    perks.push(
      bi(
        'Rapid transit is ' + metres(Math.round(s.transit)) + ' away.',
        'أقرب محطة قطار على بُعد ' + metres(Math.round(s.transit)) + '.',
      ),
    )
  if (s.people > 0)
    perks.push(
      bi(
        'About ' + num(s.people) + ' people live within ' + radius + '.',
        'حوالي ' + num(s.people) + ' شخص يسكنون ضمن ' + radius + '.',
      ),
    )
  if (s.shops)
    perks.push(
      bi(
        num(s.shops) + ' shops are mapped within ' + radius + '.',
        'يوجد ' + num(s.shops) + ' محلًا على الخريطة ضمن ' + radius + '.',
      ),
    )
  // Requirements the data cannot confirm come first: the person asked.
  for (const u of s.unverified ?? [])
    checks.push(t('Not confirmed: {item}', { item: unverifiedText(u) }))
  if (s.rule?.status === 'Needs review')
    checks.push(
      t('Zoning for this use is not reviewed here: {level}.', {
        level: zoningText(s.zoning),
      }),
    )
  const frontage = s.premises?.frontage?.value
  if (frontage === 'interiorPossible')
    checks.push(
      t('It may be an interior or set-back unit. Check the entrance.'),
    )
  for (const [kind, line] of tradeoffLines(s, meta))
    if (kind === 'weakness') checks.push(line)
  if (conflict)
    checks.push(
      bi(
        'Records disagree about occupancy. Check the exact unit.',
        'السجلات متضاربة. تأكّد إذا المحل نفسه مشغول.',
      ),
    )
  if (s.competition > 0 && s.nearestRival)
    checks.push(
      bi(
        'Possible competition from ' +
          iso(s.nearestRival) +
          ', ' +
          metres(s.nearestRivalMetres) +
          ' away.',
        'منافس محتمل على بُعد ' +
          metres(s.nearestRivalMetres) +
          '، ' +
          iso(s.nearestRival) +
          '.',
      ),
    )
  if (!checks.length && s.transit > 500)
    checks.push(
      bi(
        'The nearest train station is ' +
          metres(Math.round(s.transit)) +
          ' away.',
        'أقرب محطة قطار على بُعد ' + metres(Math.round(s.transit)) + '.',
      ),
    )
  checks.push(
    existing
      ? bi(
          'Confirm the space is still available and your business is allowed.',
          'تأكّد إن المحل لسه متاح وإن النشاط مسموح.',
        )
      : bi(
          'Check whether you can buy and redevelop this land. It may already be occupied.',
          'تأكّد من إمكانية شراء الأرض والبناء عليها. قد تكون مشغولة.',
        ),
  )
  return (
    <section key={s.id} className="atlas-brief">
      <div className="brief-tools">
        <button onClick={back}>
          <ArrowLeft size={16} />
          {bi('Back to chat', 'العودة للمحادثة')}
        </button>
        {/* Moving between places sits with the other navigation, so the
            bottom row keeps only actions on this place. */}
        {rank > 0 && sites.length > 1 && (
          <button
            className="next-place"
            onClick={() => select(sites[rank % sites.length])}
          >
            {bi('Next place', 'الموقع التالي')}
            <ArrowRight size={14} />
          </button>
        )}
        {bookmark}
      </div>
      <div className="atlas-kicker">
        {rank > 0 && '#' + rank + ' · '}
        <bdi>{s.area}</bdi>
      </div>
      <h1 tabIndex={-1}>
        <SiteName site={s} sites={sites} />
      </h1>
      <p className="atlas-caption">
        {existing
          ? s.status === 'Vacant UC'
            ? t('Space under construction')
            : bi('Existing space', 'محل قائم')
          : s.traits?.occupancy === 'potentiallyVacant'
            ? t('Potentially vacant land, not confirmed')
            : bi(
                'Land for potential redevelopment',
                'أرض محتملة لإعادة التطوير',
              )}
        {s.traits?.type &&
          s.traits.type !== 'shoppingCentre' &&
          s.traits.type !== 'unknown' &&
          ' · ' + premisesTypeText(s.traits)}
        {s.premises?.mall &&
          ' · ' +
            t('In {name}', {
              name:
                s.premises.mall.name === 'Unnamed shopping centre'
                  ? t('a shopping centre')
                  : s.premises.mall.name,
            })}
        {boundary &&
          ' · ' +
            (boundary.kind === 'building'
              ? bi(
                  'Building highlighted, unit unconfirmed',
                  'المبنى محدد، الوحدة غير مؤكدة',
                )
              : boundary.geometry
                ? bi('Land highlighted', 'الأرض محددة')
                : bi('Exact boundary unknown', 'الحدود غير معروفة'))}
      </p>
      {[
        requested.length
          ? [MapPin, bi('Your priorities', 'حسب طلبك'), requested]
          : [Plus, bi('What works', 'نقاط القوة'), perks.slice(0, 2)],
        [Minus, bi('What to check', 'أمور تحتاج تتأكد منها'), checks],
      ].map(
        ([Icon, title, items]) =>
          items.length > 0 && (
            <section key={title}>
              <h2>{title}</h2>
              {items.map((line) => (
                <p key={line}>
                  <Icon size={15} />
                  <span>{line}</span>
                </p>
              ))}
            </section>
          ),
      )}
      {/* Evidence stays one tap away so the summary stays short. */}
      {s.premises?.facts?.length > 0 && (
        <details className="brief-evidence">
          <summary>{t('What is known and unknown')}</summary>
          <p>
            {[
              s.evidence && evidenceLabel(s.evidence),
              t('{n}% of weight measured', { n: s.coverage }),
              stabilityText(s),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p>
            {[premisesTypeText(s.traits), occupancyText(s.traits)]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {s.zoning && <p>{zoningText(s.zoning)}</p>}
          <Facts facts={s.premises.facts} />
        </details>
      )}
      {/* Actions on this place stay pinned to the panel bottom. */}
      <div className="brief-links">
        <button onClick={panorama}>
          <View size={16} />
          {t('View site in 360°')}
        </button>
        <button onClick={more}>
          {bi('Full details', 'كل التفاصيل')}
          <ChevronRight size={15} />
        </button>
      </div>
    </section>
  )
}

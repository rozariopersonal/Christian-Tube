# Onboarding and shared settings

## Scope and analysis

The implementation follows the reviewed HTML flow. The existing onboarding
controller remains responsible for setup, authentication, channel subscriptions,
Bible installation and preference persistence. The six setup steps remain
stable. The welcome screen precedes them, and reader font pages sit inside the
fifth step.

The current app already provides the Profile language row, Bible translation
list, choice chip, search field, reader controls and theme service. These
controls are reused or extracted where their presentation must be shared.

| Surface | Flutter controls and behavior |
| --- | --- |
| Welcome | Centered logo and welcome title, bordered feature panels, AI Assistance labels and a full-width Continue button. Native fade and translation run once. Panels use two columns for the middle features on medium and expanded screens. The layout scales to fit without scrolling. |
| Login | Shared brand surface with the app header, progress and Skip. The existing Google sign-in control uses a cream surface and dark text. Guest continuation sits directly below it. Signed-in details and actions are centered without a card. Returning-user authentication keeps its existing routing. |
| Languages | Profile `LanguageSelectionRow`, `PillSearchField` and dividers. The parent scrolls naturally. Selection is staged and at least one language remains. |
| Channels | Existing `ChannelSelectionRow`, directory headings and search field. Follow and favourite actions remain individual. |
| Bible | Shared `BibleTranslationList` and `BibleVersionSelectionRow` used by onboarding, Profile and the reader picker. Name, muted language, accent badge and selection indicator are shared. |
| Reader text | Existing `FontSizeStepperSlider` and `LineSpacingSelector` use a non-persisting draft appearance. Choice chips set letter spacing. |
| Reader fonts | One page per selected language. An `AppChoiceChip` opens a `MenuAnchor` with checked rows. The selected font badge sits beside the language heading. Previous and Next flank the font position above the preview and select adjacent fonts. The controller resolves fonts through `ReaderFontsService`, tracks loading and failure, and ignores stale completions. |
| Appearance | Shared `AppearanceSettingsList` uses `ListTile`, dividers, swatches and `ChannelSelectionIndicator`. Profile retains System Default and its OLED switch. Onboarding stages Light, Dark or AMOLED and the accent. |

## Colors and layout

Use `context.tokens` for backgrounds, surfaces, borders, primary and muted
text. Selection indicators use `context.primary` and the theme's on-primary
color. Bible code badges use the accent at 14% opacity and `accentText`.
Accent swatches come from `AppColorTheme.values`. Welcome and login use the
existing `PromoPosterPalette` gradient and cream foreground. The surrounding
onboarding shell keeps its adaptive width and navigation behavior.

## Persistence and dependencies

The draft reader appearance does not write preferences during setup. On
completion the controller saves size, line height, letter spacing and
per-language font IDs. Reader text styles in Bible, books, articles and songs
consume the saved spacing. The letter spacing values for Condensed, Normal and Wide are
-0.2, 0 and 0.5 logical pixels. Existing line-height defaults are preserved.
Theme changes are applied through `ThemeService` after Bible setup succeeds.
The Profile appearance page continues to apply changes immediately.

## Verification

Exercise selection, search, minimum-language enforcement, font loading and
retry, navigation between language pages, theme persistence and Bible setup
failure. Check shared rows at compact, medium and expanded widths and in light,
dark and AMOLED themes. The onboarding Maestro flow covers the revised
critical path. Run Flutter analysis, tests with coverage, the diff-coverage
check and the repository smoke flow before release.

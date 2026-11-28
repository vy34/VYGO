import StorefrontMultiLookup from './StorefrontMultiLookup'

const languages = [
  ['vi', 'Tiếng Việt', 'Vietnamese'],
  ['en', 'Tiếng Anh', 'English'],
  ['zh', 'Tiếng Trung', 'Chinese'],
  ['ja', 'Tiếng Nhật', 'Japanese'],
  ['ko', 'Tiếng Hàn', 'Korean'],
  ['fr', 'Tiếng Pháp', 'French'],
  ['de', 'Tiếng Đức', 'German'],
  ['es', 'Tiếng Tây Ban Nha', 'Spanish'],
  ['ru', 'Tiếng Nga', 'Russian'],
  ['th', 'Tiếng Thái', 'Thai'],
  ['id', 'Tiếng Indonesia', 'Indonesian'],
  ['ar', 'Tiếng Ả Rập', 'Arabic'],
] as const

export const defaultSupportedLanguages = 'Tiếng Việt, Tiếng Anh'

export default function StorefrontLanguageLookup({
  id,
  value,
  vi,
  onChange,
}: {
  id: string
  value: string
  vi: boolean
  onChange: (value: string) => void
}) {
  return (
    <StorefrontMultiLookup
      id={id}
      value={value}
      vi={vi}
      onChange={onChange}
      choices={languages}
      maxLength={200}
      label={vi ? 'Ngôn ngữ hỗ trợ' : 'Supported languages'}
      placeholder={vi ? 'Tìm và chọn ngôn ngữ…' : 'Find and select a language…'}
    />
  )
}

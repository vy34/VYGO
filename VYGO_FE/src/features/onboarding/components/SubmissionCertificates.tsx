import type { VerificationCase } from '../api/onboardingApi'

export default function SubmissionCertificates({ submission, vi }: { submission: VerificationCase; vi: boolean }) {
  if (submission.requestedLevel < 2) return null
  const certificates = submission.snapshot.certificates
  const name = (value: string) => value.trim() || (vi ? 'Chứng nhận chưa có tên' : 'Unnamed certificate')
  return (
    <strong
      title={certificates
        .map((certificate) => `${name(certificate.name)} · ${vi ? 'Số' : 'No.'}: ${certificate.number.trim() || '—'}`)
        .join('\n')}
    >
      {certificates.length
        ? certificates.map((certificate) => name(certificate.name)).join(' · ')
        : vi
          ? 'Xác minh chứng nhận'
          : 'Certificate verification'}
    </strong>
  )
}

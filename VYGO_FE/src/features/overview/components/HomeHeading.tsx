type HomeHeadingProps = { id: string; lead: string; accent: string }

export default function HomeHeading({ id, lead, accent }: HomeHeadingProps) {
  return (
    <h2 id={id} className="home-heading" data-home-reveal>
      <span className="home-heading-line">
        <span>{lead}</span>
      </span>{' '}
      <em className="home-heading-line">
        <span>{accent}</span>
      </em>
    </h2>
  )
}

import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/')({ component: ProjectsDirectory })

function ProjectsDirectory() {
  return (
    <main>
      <h1>Projects directory</h1>
      <p>Explore the personal projects hosted here.</p>
      <ul>
        <li>
          <Link to="/loveless">Loveless</Link> — relationship themes in Billboard Hot 100 history.
        </li>
      </ul>
    </main>
  )
}

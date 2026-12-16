import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="page centered-state">
      <span className="error-code">404</span>
      <h1>That room isn’t in House Hub.</h1>
      <p>The route may have moved, or it has not been planned yet.</p>
      <Link className="button button--primary" to="/">Return Home</Link>
    </div>
  )
}

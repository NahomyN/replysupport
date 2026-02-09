export default function Home() {
  return (
    <main style={{ padding: 24, fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial' }}>
      <h1 style={{ fontSize: 24, marginBottom: 8 }}>ReplySupport API</h1>
      <p style={{ color: '#555', marginBottom: 16 }}>
        Backend API for the ReplySupport Gmail extension. No user-facing UI.
      </p>
      <ul style={{ lineHeight: 1.8 }}>
        <li>POST /api/actions/execute</li>
        <li>POST /api/generate-draft</li>
        <li>POST /api/approvals/log</li>
        <li>POST /api/stripe/refund</li>
        <li>POST /api/stripe/change-plan</li>
        <li>POST /api/stripe/subscriptions/cancel</li>
        <li>POST /api/stripe/customers/search</li>
        <li>GET /api/stripe/oauth/authorize</li>
        <li>GET /api/stripe/oauth/callback</li>
        <li>POST /api/stripe/oauth/complete</li>
        <li>POST /api/stripe/oauth/refresh</li>
        <li>GET /api/health</li>
      </ul>
    </main>
  );
}

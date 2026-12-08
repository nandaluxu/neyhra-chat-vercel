// Entry server lokal (node --env-file=.env dev.js / npm start).
import app from './lib/app.js'

const PORT = parseInt(process.env.PORT) || 3000

app.listen(PORT, () => {
  console.log(`neyhra-chat: http://localhost:${PORT}`)
})

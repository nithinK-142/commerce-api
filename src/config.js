import './env.js'

const port = Number.parseInt(process.env.PORT || '3001', 10)

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : 3001,
}

export default config

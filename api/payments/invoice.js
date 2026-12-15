import { endpoint, methods, respond } from '../../server/payments.js'
export const GET = () => respond(methods())
export const POST = endpoint('invoice')

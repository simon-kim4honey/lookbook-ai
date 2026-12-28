import { WorkerEntrypoint, WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import { NonRetryableError } from 'cloudflare:workflows'

type GenerationParams = { projectId: string; origin: string; token: string }
type Env = { GS_GENERATION: Workflow<GenerationParams> }

const MAX_ITERATIONS = 300

export class GsGenerationWorkflow extends WorkflowEntrypoint<Env, GenerationParams> {
  async run(event: WorkflowEvent<GenerationParams>, step: WorkflowStep) {
    const { projectId, origin, token } = event.payload
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const result = await step.do(
        `advance-${i}`,
        { retries: { limit: 6, delay: '10 seconds', backoff: 'exponential' }, timeout: '3 minutes' },
        async () => {
          const res = await fetch(`${origin}/api/internal/gov-support/projects/${projectId}/advance`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
          if (res.status === 401 || res.status === 404) throw new NonRetryableError(`advance ${res.status}`)
          if (!res.ok) throw new Error(`advance ${res.status}`)
          const { status, busy } = (await res.json()) as { status: string; busy: boolean }
          return { status, busy }
        }
      )
      if (result.status !== 'generating') return result
      if (result.busy) await step.sleep(`wait-${i}`, '10 seconds')
    }
    throw new Error(`generation did not finish within ${MAX_ITERATIONS} iterations`)
  }
}

export default class extends WorkerEntrypoint<Env> {
  async fetch() {
    return new Response('Not found', { status: 404 })
  }

  async startGeneration(params: GenerationParams): Promise<string> {
    const instance = await this.env.GS_GENERATION.create({ id: `${params.projectId}-${Date.now()}`, params })
    return instance.id
  }
}

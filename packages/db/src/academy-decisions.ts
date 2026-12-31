/**
 * What the platform team decided about Academy workshops, certificates and hosts. As with lesson
 * takedowns, the newest of a pair of audit events decides, so no table has to be kept in step.
 */
export const DECISIONS = {
  /** Target: the workshop. */
  cancelled: ['platform.workshop.cancelled', 'platform.workshop.reinstated'],
  /** Target: the certificate id. */
  withdrawn: ['platform.certificate.withdrawn', 'platform.certificate.restored'],
  /** Target: the host's account. */
  stopped: ['platform.host.stopped', 'platform.host.allowed'],
} as const;

/** SQL that is 1 while the decision stands for the id in `column`, else 0. Takes no parameters. */
export const decided = (decision: keyof typeof DECISIONS, column: string) => {
  const [on, off] = DECISIONS[decision];
  return `(COALESCE((SELECT de.action FROM platform_events de WHERE de.target_id = ${column} AND de.action IN ('${on}', '${off}')
    ORDER BY de.created_at DESC, de.id DESC LIMIT 1), '') = '${on}')`;
};

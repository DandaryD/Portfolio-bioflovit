/**
 * ============================================================
 * BioFlovit — Backend (cópia de portfólio)
 * Arquivo: src/yampi/yampi-dates.ts
 * ------------------------------------------------------------
 * Conversão das datas do payload da Yampi para instantes UTC.
 *
 * Papel no sistema: o payload traz datas em formatos herdados do PHP —
 * objeto com date/timezone, texto sem fuso no envelope e, às vezes, ISO com
 * deslocamento. Interpretar texto sem fuso como UTC deslocaria o pedido em
 * horas e quebraria filtro por período e a detecção de evento fora de
 * ordem. Este arquivo converte tudo para Date (instante UTC) usando o Intl
 * do Node com a base IANA, sem biblioteca de datas.
 *
 * Funções puras e tolerantes: formato irreconhecível devolve null e quem
 * chama decide se o campo era obrigatório.
 * ============================================================
 */

/**
 * Datas da Yampi.
 *
 * O payload oficial traz objetos do PHP —
 *   { date: "2025-01-01 12:00:00.000000", timezone_type: 3,
 *     timezone: "America/Sao_Paulo" }
 * — e o campo `time` do envelope vem como "2025-01-01 12:00:00", sem fuso.
 * Tratar isso como UTC deslocaria todo pedido em três horas e quebraria
 * filtro por período e a comparação de eventos fora de ordem.
 *
 * A conversão usa o Intl do próprio Node (base IANA completa), sem
 * dependência de biblioteca de datas.
 */

/**
 * Formatos reconhecidos: WALL_TIME é o relógio de parede sem fuso
 * (AAAA-MM-DD HH:mm:ss, com fração opcional); WITH_OFFSET é ISO 8601 já com
 * Z ou deslocamento, que o Date interpreta sozinho.
 */
const WALL_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?$/;
const WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * Testa se o texto é um fuso IANA válido perguntando ao Intl. Fuso inválido
 * no payload não derruba o webhook: parseWallTime cai para o padrão.
 */
function isIanaTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Deslocamento do fuso em relação a UTC, no instante dado. */
function timezoneOffsetMs(timeZone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour') % 24,
    read('minute'),
    read('second'),
  );
  // O Intl não devolve milissegundos; compara no segundo inteiro.
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** "2025-01-01 12:00:00" no fuso dado -> instante UTC. */
/**
 * Converte relógio de parede num fuso para o instante UTC correspondente.
 * Entrada: texto no formato WALL_TIME e nome do fuso. Saída: Date ou null.
 * O cálculo estima o deslocamento do fuso, corrige e repete uma vez, porque
 * perto de virada de horário de verão o primeiro palpite pode cair do outro
 * lado da virada. Fração de segundo é truncada para milissegundos.
 */
export function parseWallTime(value: string, timeZone: string): Date | null {
  const match = WALL_TIME.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction] = match;
  const milliseconds = fraction ? Number(fraction.padEnd(3, '0').slice(0, 3)) : 0;
  const guess = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    milliseconds,
  );
  const zone = isIanaTimezone(timeZone) ? timeZone : 'America/Sao_Paulo';
  let instant = guess - timezoneOffsetMs(zone, guess);
  // Perto de uma virada de horário de verão o primeiro palpite pode cair do
  // outro lado da virada; uma segunda passada com o deslocamento certo fecha.
  const corrected = guess - timezoneOffsetMs(zone, instant);
  if (corrected !== instant) instant = corrected;
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Aceita o objeto { date, timezone }, ISO 8601 com fuso e o texto sem fuso
 * do envelope. Devolve null para qualquer outra coisa — quem chama decide se
 * o campo era obrigatório.
 */
/**
 * Porta única de leitura de data do payload: aceita string ISO com fuso,
 * string sem fuso (interpretada no fuso padrão configurado) e objeto
 * { date, timezone } — incluindo timezone como deslocamento fixo, formato
 * que o PHP também emite. Qualquer outra coisa devolve null.
 */
export function parseYampiDate(
  value: unknown,
  defaultTimezone: string,
): Date | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (WITH_OFFSET.test(trimmed)) {
      const date = new Date(trimmed);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    return parseWallTime(trimmed, defaultTimezone);
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const date = record['date'];
    if (typeof date !== 'string') return null;
    const timezone =
      typeof record['timezone'] === 'string' && record['timezone'] !== ''
        ? record['timezone']
        : defaultTimezone;
    // timezone_type 1 do PHP traz deslocamento ("-03:00"), não nome IANA.
    const offset = /^([+-])(\d{2}):(\d{2})$/.exec(timezone);
    if (offset) {
      const wall = parseWallTime(date, 'UTC');
      if (!wall) return null;
      const sign = offset[1] === '-' ? -1 : 1;
      const minutes = sign * (Number(offset[2]) * 60 + Number(offset[3]));
      return new Date(wall.getTime() - minutes * 60_000);
    }
    return parseWallTime(date, timezone);
  }
  return null;
}

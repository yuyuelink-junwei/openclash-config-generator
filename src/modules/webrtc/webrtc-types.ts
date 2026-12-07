export interface WebRtcRuleEditor {
  domainRegex: string
  ports: string[]
  domainSuffixes: string[]
}
export interface SniffProtocolConfig {
  ports: Array<number | string>
  'override-destination'?: boolean
  [key: string]: unknown
}
export interface MihomoSnifferConfig {
  enable: boolean
  'force-dns-mapping'?: boolean
  'parse-pure-ip'?: boolean
  'override-destination'?: boolean
  sniff: {
    HTTP?: SniffProtocolConfig
    TLS?: SniffProtocolConfig
    QUIC?: SniffProtocolConfig
    [key: string]: unknown
  }
  'force-domain'?: string[]
  'skip-domain'?: string[]
  [key: string]: unknown
}
export interface WebRtcEditorState {
  rulesEnabled: boolean
  snifferEnabled: boolean
  domainRegex: string
  portsText: string
  domainSuffixesText: string
  parsePureIp: boolean
  forceDnsMapping: boolean
  overrideDestination: boolean
  httpSniffEnabled: boolean
  tlsSniffEnabled: boolean
  quicSniffEnabled: boolean
  httpPortsText: string
  tlsPortsText: string
  quicPortsText: string
  httpOverrideDestination: boolean
}
export interface WebRtcRuleResult {
  rules: string[]
  errors: string[]
}

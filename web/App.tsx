import { StatusBar } from 'expo-status-bar';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type ScrollViewInstance,
  type TextInputInstance,
  View,
  useWindowDimensions,
} from 'react-native';

import {
  askAboutData,
  chartUrl,
  fetchDashboard,
  type ChatResponse,
  type Dashboard,
  type Filters,
  uploadCsv,
} from './src/api';

type Message = {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  sources?: string[];
};

const EMPTY_FILTERS: Filters = { region: '', category: '', segment: '' };
const COLORS = {
  background: '#f6f5f2',
  surface: '#ffffff',
  ink: '#20212a',
  muted: '#777985',
  accent: '#6e63f6',
  accentSoft: '#eeecff',
  green: '#178b68',
  border: '#e9e8e4',
};

function money(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function shortDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

function MetricCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: 'violet' | 'mint' | 'sand' | 'rose';
}) {
  return (
    <View style={[styles.metricCard, METRIC_TONE_STYLES[tone]]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricDetail}>{detail}</Text>
    </View>
  );
}

function FilterChips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {['All', ...options].map((option) => {
            const selected = (value || 'All') === option;
            return (
              <Pressable
                key={option}
                onPress={() => onChange(option === 'All' ? '' : option)}
                style={[styles.filterChip, selected && styles.filterChipSelected]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selected && styles.filterChipTextSelected,
                  ]}
                >
                  {option}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

function ChartCard({
  title,
  subtitle,
  chart,
  filters,
}: {
  title: string;
  subtitle: string;
  chart: string;
  filters: Filters;
}) {
  const uri = useMemo(() => chartUrl(chart, filters), [chart, filters]);
  return (
    <View style={styles.chartCard}>
      <View style={styles.chartHeading}>
        <View style={styles.flexOne}>
          <Text style={styles.chartTitle}>{title}</Text>
          <Text style={styles.chartSubtitle}>{subtitle}</Text>
        </View>
        <View style={styles.chartBadge}>
          <Text style={styles.chartBadgeText}>SEABORN</Text>
        </View>
      </View>
      <Image
        source={{ uri }}
        accessibilityLabel={title}
        resizeMode="contain"
        style={styles.chartImage}
      />
    </View>
  );
}

function ChatBubble({ message }: { message: Message }) {
  const user = message.role === 'user';
  return (
    <View style={[styles.messageRow, user && styles.messageRowUser]}>
      {!user && (
        <View style={styles.botAvatar}>
          <Text style={styles.botAvatarText}>✳</Text>
        </View>
      )}
      <View style={[styles.messageBubble, user && styles.messageBubbleUser]}>
        <Text style={[styles.messageText, user && styles.messageTextUser]}>
          {message.text}
        </Text>
        {!!message.sources?.length && (
          <Text style={styles.sourceText}>
            Grounded in {message.sources.join(' · ')}
          </Text>
        )}
      </View>
    </View>
  );
}

function ChatWorkspace({
  messages,
  sending,
  question,
  setQuestion,
  ask,
  mobile,
  inputRef,
}: {
  messages: Message[];
  sending: boolean;
  question: string;
  setQuestion: (value: string) => void;
  ask: (prompt?: string) => Promise<void>;
  mobile: boolean;
  inputRef?: RefObject<TextInputInstance | null>;
}) {
  return (
    <View style={[styles.chatPanel, mobile && styles.chatPanelMobile]}>
      <View style={styles.chatHeader}>
        <View style={styles.chatHeaderTitle}>
          <View style={styles.chatSpark}>
            <Text style={styles.chatSparkText}>✳</Text>
          </View>
          <View>
            <Text style={styles.chatTitle}>Ask your data</Text>
            <Text style={styles.chatSubtitle}>Local RAG assistant</Text>
          </View>
        </View>
        <View style={styles.onlineDot} />
      </View>
      <Text style={styles.chatContext}>
        Answers are grounded in retrieved definitions and verified calculations.
      </Text>
      <ScrollView
        style={styles.messages}
        contentContainerStyle={styles.messageList}
        showsVerticalScrollIndicator={false}
      >
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}
        {sending && (
          <View style={styles.thinkingRow}>
            <ActivityIndicator size="small" color={COLORS.accent} />
            <Text style={styles.thinkingText}>Checking your data…</Text>
          </View>
        )}
      </ScrollView>
      <View style={styles.suggestions}>
        <Text style={styles.suggestionLabel}>TRY ASKING</Text>
        {[
          'Which region has the most sales?',
          'Compare profit by category',
          'How did sales change over time?',
        ].map((suggestion) => (
          <Pressable
            key={suggestion}
            disabled={sending}
            onPress={() => void ask(suggestion)}
            style={styles.suggestionChip}
          >
            <Text style={styles.suggestionText}>{suggestion}  ↗</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.chatComposer}>
        <TextInput
          value={question}
          onChangeText={setQuestion}
          onSubmitEditing={() => void ask()}
          placeholder="Ask a question…"
          placeholderTextColor="#a1a1aa"
          returnKeyType="send"
          maxLength={500}
          style={styles.chatInput}
          accessibilityLabel="Ask a question about the sales data"
          ref={inputRef}
        />
        <Pressable
          onPress={() => void ask()}
          disabled={!question.trim() || sending}
          style={[
            styles.sendButton,
            (!question.trim() || sending) && styles.sendButtonDisabled,
          ]}
          accessibilityLabel="Send question"
        >
          <Text style={styles.sendButtonText}>↑</Text>
        </Pressable>
      </View>
      <Text style={styles.chatFootnote}>Your questions stay on this device.</Text>
    </View>
  );
}

export default function App() {
  const { width } = useWindowDimensions();
  const wide = width >= 1120;
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [nextMessageId, setNextMessageId] = useState(2);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      role: 'assistant',
      text: 'I can help you explore this dataset. Try asking which region leads in sales, or how discounting relates to profit.',
    },
  ]);
  const contentScroll = useRef<ScrollViewInstance>(null);
  const chatInput = useRef<TextInputInstance>(null);
  const performanceOffset = useRef(0);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setDashboard(await fetchDashboard(filters));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load the dashboard.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setFilter = (key: keyof Filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const chooseCsv = async () => {
    setError('');
    setNotice('');
    try {
      const selection = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
        base64: false,
        multiple: false,
      });
      if (selection.canceled || !selection.assets[0]) return;
      setUploading(true);
      setNotice(await uploadCsv(selection.assets[0]));
      setFilters(EMPTY_FILTERS);
      setDashboard(await fetchDashboard(EMPTY_FILTERS));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load that CSV.');
    } finally {
      setUploading(false);
    }
  };

  const ask = async (prompt = question) => {
    const text = prompt.trim();
    if (!text || sending) return;
    const userMessage: Message = { id: nextMessageId, role: 'user', text };
    setMessages((current) => [...current, userMessage]);
    setNextMessageId((current) => current + 1);
    setQuestion('');
    setSending(true);
    try {
      const result: ChatResponse = await askAboutData(text, filters);
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId + 1,
          role: 'assistant',
          text: result.answer,
          sources: result.sources.map((source) => source.source),
        },
      ]);
      setNextMessageId((current) => current + 2);
    } catch (reason) {
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId + 1,
          role: 'assistant',
          text: reason instanceof Error ? reason.message : 'The local assistant could not answer.',
        },
      ]);
      setNextMessageId((current) => current + 2);
    } finally {
      setSending(false);
    }
  };

  const filterOptions = dashboard?.filters;

  return (
    <View style={[styles.app, !wide && styles.appMobile]}>
      <StatusBar style="dark" />
      {wide && (
        <View style={styles.sidebar}>
          <View style={styles.brand}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>r</Text>
            </View>
            <View>
              <Text style={styles.brandName}>retail</Text>
              <Text style={styles.brandCaption}>INSIGHTS STUDIO</Text>
            </View>
          </View>
          <Text style={styles.sideSection}>WORKSPACE</Text>
          <Pressable
            onPress={() => {
              setFilters(EMPTY_FILTERS);
              contentScroll.current?.scrollTo({ y: 0, animated: true });
            }}
            style={styles.sideItemActive}
          >
            <Text style={styles.sideIcon}>▦</Text>
            <Text style={styles.sideItemTextActive}>Overview</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              contentScroll.current?.scrollTo({
                y: performanceOffset.current,
                animated: true,
              })
            }
            style={styles.sideItem}
          >
            <Text style={styles.sideIcon}>◷</Text>
            <Text style={styles.sideItemText}>Performance</Text>
          </Pressable>
          <Pressable onPress={() => chatInput.current?.focus()} style={styles.sideItem}>
            <Text style={styles.sideIcon}>✳</Text>
            <Text style={styles.sideItemText}>Ask your data</Text>
          </Pressable>
          <View style={styles.sidebarSpacer} />
          <View style={styles.localCard}>
            <View style={styles.localDot} />
            <Text style={styles.localCardTitle}>Private workspace</Text>
            <Text style={styles.localCardText}>
              Your data stays on this device.
            </Text>
          </View>
          <Text style={styles.sideFooter}>RETAIL SALES · LOCAL</Text>
        </View>
      )}

      <View style={styles.main}>
        <View style={[styles.topbar, !wide && styles.topbarMobile]}>
          {!wide && (
            <View style={styles.brandCompact}>
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>r</Text>
              </View>
              <Text style={styles.brandName}>retail</Text>
            </View>
          )}
          <View style={styles.topbarActions}>
            <View style={styles.privacyPill}>
              <View style={styles.localDot} />
              <Text style={styles.privacyText}>LOCAL · PRIVATE</Text>
            </View>
            <Pressable
              onPress={() => void chooseCsv()}
              disabled={uploading}
              style={({ pressed }) => [
                styles.uploadButton,
                pressed && styles.buttonPressed,
                uploading && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.uploadButtonText}>
                {uploading ? 'Loading CSV…' : '＋  Load a CSV'}
              </Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          ref={contentScroll}
          style={styles.pageScroll}
          contentContainerStyle={[styles.pageContent, !wide && styles.pageContentMobile]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.pageIntro}>
            <View>
              <Text style={styles.eyebrow}>YOUR BUSINESS, AT A GLANCE</Text>
              <Text style={styles.pageTitle}>Retail overview</Text>
              <Text style={styles.pageSubtitle}>
                A clearer view of what’s moving your business.
              </Text>
            </View>
            {dashboard && (
              <View style={styles.datePill}>
                <Text style={styles.datePillIcon}>◷</Text>
                <Text style={styles.datePillText}>
                  {shortDate(dashboard.date_range.start)} – {shortDate(dashboard.date_range.end)}
                </Text>
              </View>
            )}
          </View>

          {!!error && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => void refresh()}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          )}
          {!!notice && (
            <View style={styles.noticeBanner}>
              <Text style={styles.noticeText}>{notice}</Text>
              <Pressable onPress={() => setNotice('')}>
                <Text style={styles.noticeDismiss}>×</Text>
              </Pressable>
            </View>
          )}

          {dashboard && (
            <>
              <View style={styles.sourceLine}>
                <Text style={styles.sourceLabel}>{dashboard.source}</Text>
                <Text style={styles.sourceDot}>·</Text>
                <Text style={styles.sourceLabel}>
                  {dashboard.records.toLocaleString()} records
                </Text>
                <Text style={styles.sourceDot}>·</Text>
                <Text style={styles.sourceLabel}>
                  {money(dashboard.kpis.sales)} total sales
                </Text>
              </View>

              <View style={styles.filterPanel}>
                <View style={styles.filterPanelHeader}>
                  <Text style={styles.filterPanelTitle}>Explore your data</Text>
                  {(filters.region || filters.category || filters.segment) && (
                    <Pressable onPress={() => setFilters(EMPTY_FILTERS)}>
                      <Text style={styles.clearFilters}>Clear filters</Text>
                    </Pressable>
                  )}
                </View>
                <View style={styles.filterLines}>
                  <FilterChips
                    label="REGION"
                    options={filterOptions?.regions ?? []}
                    value={filters.region}
                    onChange={(value) => setFilter('region', value)}
                  />
                  <FilterChips
                    label="SEGMENT"
                    options={filterOptions?.segments ?? []}
                    value={filters.segment}
                    onChange={(value) => setFilter('segment', value)}
                  />
                  <FilterChips
                    label="CATEGORY"
                    options={filterOptions?.categories ?? []}
                    value={filters.category}
                    onChange={(value) => setFilter('category', value)}
                  />
                </View>
              </View>

              <View style={styles.sectionHeading}>
                <View>
                  <Text style={styles.sectionTitle}>The big picture</Text>
                  <Text style={styles.sectionSubtitle}>Key numbers for your selected view</Text>
                </View>
                {loading && <ActivityIndicator color={COLORS.accent} />}
              </View>
              <View style={styles.metricGrid}>
                <MetricCard
                  label="NET SALES"
                  value={money(dashboard.kpis.sales)}
                  detail={`${dashboard.kpis.orders.toLocaleString()} orders`}
                  tone="violet"
                />
                <MetricCard
                  label="TOTAL PROFIT"
                  value={money(dashboard.kpis.profit)}
                  detail={`${(dashboard.kpis.margin * 100).toFixed(1)}% profit margin`}
                  tone="mint"
                />
                <MetricCard
                  label="AVG. ORDER VALUE"
                  value={money(dashboard.kpis.average_order_value)}
                  detail="per distinct order"
                  tone="sand"
                />
                <MetricCard
                  label="UNITS SOLD"
                  value={dashboard.kpis.units.toLocaleString()}
                  detail="across all products"
                  tone="rose"
                />
              </View>

              <View
                style={styles.sectionHeading}
                onLayout={(event) => {
                  performanceOffset.current = event.nativeEvent.layout.y;
                }}
              >
                <View>
                  <Text style={styles.sectionTitle}>Patterns & performance</Text>
                  <Text style={styles.sectionSubtitle}>
                    Seaborn visualizations update with your filters
                  </Text>
                </View>
                <Text style={styles.sectionCounter}>01 — 06</Text>
              </View>
              <View style={styles.chartGrid}>
                <ChartCard
                  title="Sales & profit over time"
                  subtitle="Monthly performance"
                  chart="monthly"
                  filters={filters}
                />
                <ChartCard
                  title="Sales & profit by category"
                  subtitle="Where revenue is coming from"
                  chart="category"
                  filters={filters}
                />
                <ChartCard
                  title="Regional performance"
                  subtitle="Compare your markets"
                  chart="region"
                  filters={filters}
                />
                <ChartCard
                  title="Discount & profitability"
                  subtitle="Weighted profit margin by band"
                  chart="discount"
                  filters={filters}
                />
                <ChartCard
                  title="Customer segments"
                  subtitle="Sales by customer group"
                  chart="segments"
                  filters={filters}
                />
                <ChartCard
                  title="Sales channels"
                  subtitle="Online and in-store performance"
                  chart="channels"
                  filters={filters}
                />
              </View>
            </>
          )}

          {!dashboard && loading && (
            <View style={styles.loadingState}>
              <ActivityIndicator size="large" color={COLORS.accent} />
              <Text style={styles.loadingText}>Connecting to your local data…</Text>
            </View>
          )}

          <Text style={styles.footerNote}>
            Your CSV is processed locally and held in memory only. Restarting the service clears uploaded data.
          </Text>
          {!wide && (
            <ChatWorkspace
              messages={messages}
              sending={sending}
              question={question}
              setQuestion={setQuestion}
              ask={ask}
              mobile
              inputRef={chatInput}
            />
          )}
        </ScrollView>
      </View>

      {wide && (
        <ChatWorkspace
          messages={messages}
          sending={sending}
          question={question}
          setQuestion={setQuestion}
          ask={ask}
          mobile={false}
          inputRef={chatInput}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    minHeight: 700,
  },
  appMobile: { flexDirection: 'column' },
  sidebar: {
    width: 222,
    paddingHorizontal: 18,
    paddingTop: 28,
    paddingBottom: 20,
    backgroundColor: '#f0effb',
    borderRightWidth: 1,
    borderRightColor: '#e7e5f4',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 50 },
  brandCompact: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 13,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: { color: '#fff', fontSize: 24, fontWeight: '800', lineHeight: 28 },
  brandName: { color: COLORS.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  brandCaption: { color: '#8b88a5', fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  sideSection: {
    color: '#a09db6',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 13,
    marginLeft: 10,
  },
  sideItemActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 11,
    backgroundColor: '#e1defe',
    marginBottom: 5,
  },
  sideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 5,
  },
  sideIcon: { color: COLORS.accent, fontSize: 16, width: 18, textAlign: 'center' },
  sideItemTextActive: { color: '#5045d8', fontSize: 12, fontWeight: '700' },
  sideItemText: { color: '#77768a', fontSize: 12, fontWeight: '600' },
  sidebarSpacer: { flex: 1 },
  localCard: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e8e6f4',
    marginBottom: 18,
  },
  localDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#28a47c' },
  localCardTitle: { color: COLORS.ink, fontSize: 11, fontWeight: '700', marginTop: 9 },
  localCardText: { color: COLORS.muted, fontSize: 10, lineHeight: 15, marginTop: 4 },
  sideFooter: { color: '#a09db6', fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  main: { flex: 1, minWidth: 0 },
  topbar: {
    height: 72,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 30,
    backgroundColor: 'rgba(255,255,255,0.65)',
    gap: 12,
  },
  topbarMobile: { height: 64, justifyContent: 'space-between', paddingHorizontal: 16 },
  topbarActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#edf7f2',
  },
  privacyText: { color: '#27755e', fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  uploadButton: {
    backgroundColor: COLORS.ink,
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  uploadButtonText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  buttonPressed: { opacity: 0.78 },
  buttonDisabled: { opacity: 0.6 },
  pageScroll: { flex: 1 },
  pageContent: { paddingHorizontal: 30, paddingTop: 30, paddingBottom: 28, maxWidth: 1260, width: '100%', alignSelf: 'center' },
  pageContentMobile: { paddingHorizontal: 16, paddingTop: 22 },
  pageIntro: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 14,
    marginBottom: 20,
    flexWrap: 'wrap',
  },
  eyebrow: { color: COLORS.accent, fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginBottom: 8 },
  pageTitle: { color: COLORS.ink, fontSize: 30, fontWeight: '800', letterSpacing: -1.1 },
  pageSubtitle: { color: COLORS.muted, fontSize: 12, marginTop: 6 },
  datePill: {
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  datePillIcon: { color: COLORS.accent, fontSize: 13 },
  datePillText: { color: '#575966', fontSize: 10, fontWeight: '600' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#fff0f0',
    borderWidth: 1,
    borderColor: '#f3d1d1',
    padding: 12,
    borderRadius: 10,
    marginBottom: 14,
  },
  errorText: { color: '#a43e3e', fontSize: 11, flex: 1 },
  retryText: { color: '#903333', fontSize: 11, fontWeight: '800' },
  noticeBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#eef8f3',
    padding: 12,
    borderRadius: 10,
    marginBottom: 14,
  },
  noticeText: { flex: 1, color: '#286b52', fontSize: 11 },
  noticeDismiss: { color: '#286b52', fontSize: 17, paddingHorizontal: 4 },
  sourceLine: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 15, flexWrap: 'wrap' },
  sourceLabel: { color: '#858590', fontSize: 10 },
  sourceDot: { color: '#c4c2ca', fontSize: 11 },
  filterPanel: {
    backgroundColor: COLORS.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    marginBottom: 24,
  },
  filterPanelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  filterPanelTitle: { color: COLORS.ink, fontSize: 12, fontWeight: '800' },
  clearFilters: { color: COLORS.accent, fontSize: 10, fontWeight: '700' },
  filterLines: { gap: 10 },
  filterGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  filterLabel: { width: 65, color: '#9898a2', fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  chipRow: { flexDirection: 'row', gap: 6, paddingRight: 6 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 18, backgroundColor: '#f4f4f6' },
  filterChipSelected: { backgroundColor: COLORS.accentSoft },
  filterChipText: { color: '#686975', fontSize: 9, fontWeight: '600' },
  filterChipTextSelected: { color: '#5045d8', fontWeight: '800' },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 13,
    marginTop: 5,
  },
  sectionTitle: { color: COLORS.ink, fontSize: 17, fontWeight: '800', letterSpacing: -0.4 },
  sectionSubtitle: { color: COLORS.muted, fontSize: 10, marginTop: 4 },
  sectionCounter: { color: '#a4a3ab', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 11, marginBottom: 27 },
  metricCard: {
    flexGrow: 1,
    flexBasis: 150,
    minWidth: 135,
    minHeight: 112,
    padding: 15,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.035)',
    justifyContent: 'space-between',
  },
  metric_violet: { backgroundColor: '#eceaff' },
  metric_mint: { backgroundColor: '#e5f4ed' },
  metric_sand: { backgroundColor: '#f8f0df' },
  metric_rose: { backgroundColor: '#f9e9eb' },
  metricLabel: { color: '#777584', fontSize: 8, fontWeight: '800', letterSpacing: 1 },
  metricValue: { color: COLORS.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.8, marginTop: 10 },
  metricDetail: { color: '#777584', fontSize: 9, marginTop: 5 },
  chartGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chartCard: {
    flexGrow: 1,
    flexBasis: 320,
    minWidth: 260,
    backgroundColor: COLORS.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 2,
  },
  chartHeading: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' },
  flexOne: { flex: 1 },
  chartTitle: { color: COLORS.ink, fontSize: 12, fontWeight: '800' },
  chartSubtitle: { color: COLORS.muted, fontSize: 9, marginTop: 4 },
  chartBadge: { backgroundColor: '#f3f2ff', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 4 },
  chartBadgeText: { color: COLORS.accent, fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  chartImage: { width: '100%', height: 212, marginTop: 7 },
  loadingState: { minHeight: 240, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: COLORS.muted, fontSize: 12 },
  footerNote: { color: '#9999a2', fontSize: 9, textAlign: 'center', lineHeight: 15, marginTop: 24 },
  chatPanel: {
    width: 320,
    paddingHorizontal: 17,
    paddingTop: 22,
    paddingBottom: 14,
    backgroundColor: '#fff',
    borderLeftWidth: 1,
    borderLeftColor: COLORS.border,
  },
  chatPanelMobile: {
    width: '100%',
    minHeight: 590,
    borderLeftWidth: 0,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 16,
  },
  chatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chatHeaderTitle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chatSpark: { width: 33, height: 33, borderRadius: 12, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center' },
  chatSparkText: { color: COLORS.accent, fontSize: 18, fontWeight: '700' },
  chatTitle: { color: COLORS.ink, fontSize: 13, fontWeight: '800' },
  chatSubtitle: { color: COLORS.muted, fontSize: 9, marginTop: 3 },
  onlineDot: { height: 8, width: 8, borderRadius: 5, backgroundColor: '#31a47c' },
  chatContext: { color: '#878792', fontSize: 9, lineHeight: 14, marginTop: 13, paddingBottom: 13, borderBottomWidth: 1, borderBottomColor: '#f0eff1' },
  messages: { flex: 1, minHeight: 220, marginTop: 13 },
  messageList: { gap: 13, paddingBottom: 10 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  messageRowUser: { justifyContent: 'flex-end' },
  botAvatar: { height: 22, width: 22, borderRadius: 8, backgroundColor: COLORS.accentSoft, alignItems: 'center', justifyContent: 'center' },
  botAvatarText: { color: COLORS.accent, fontSize: 12 },
  messageBubble: { maxWidth: '88%', backgroundColor: '#f5f4f8', padding: 10, borderRadius: 12, borderTopLeftRadius: 4 },
  messageBubbleUser: { backgroundColor: COLORS.accent, borderTopLeftRadius: 12, borderTopRightRadius: 4 },
  messageText: { color: '#454550', fontSize: 10, lineHeight: 16 },
  messageTextUser: { color: '#fff' },
  sourceText: { color: '#898894', fontSize: 8, lineHeight: 12, marginTop: 8 },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thinkingText: { color: COLORS.muted, fontSize: 9 },
  suggestions: { gap: 7, marginTop: 10, marginBottom: 12 },
  suggestionLabel: { color: '#a09fa9', fontSize: 8, fontWeight: '800', letterSpacing: 1, marginBottom: 2 },
  suggestionChip: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#e6e4f3', borderRadius: 15, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: '#fbfaff' },
  suggestionText: { color: '#69628d', fontSize: 9, fontWeight: '600' },
  chatComposer: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#e4e3e9', borderRadius: 12, padding: 5, backgroundColor: '#fff' },
  chatInput: { flex: 1, color: COLORS.ink, fontSize: 11, paddingHorizontal: 9, paddingVertical: 7 },
  sendButton: { width: 30, height: 30, backgroundColor: COLORS.accent, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  sendButtonDisabled: { backgroundColor: '#c8c5e8' },
  sendButtonText: { color: '#fff', fontSize: 17, fontWeight: '700', lineHeight: 21 },
  chatFootnote: { color: '#aaa9b1', fontSize: 8, textAlign: 'center', marginTop: 9 },
});

const METRIC_TONE_STYLES = {
  violet: styles.metric_violet,
  mint: styles.metric_mint,
  sand: styles.metric_sand,
  rose: styles.metric_rose,
};

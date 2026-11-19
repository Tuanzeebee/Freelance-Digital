import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../../../core/providers/core_providers.dart';
import '../data/market_repository.dart';
import '../data/marketplace_preview.dart';

part 'market_providers.g.dart';

/// The pages of a list loaded so far.
class PagedList<T> {
  const PagedList(
    this.items, {
    this.nextCursor,
    this.loadingMore = false,
    this.moreFailed = false,
  });

  PagedList.first(MarketPage<T> page)
    : this(page.items, nextCursor: page.nextCursor);

  final List<T> items;
  final String? nextCursor;
  final bool loadingMore;
  final bool moreFailed;

  bool get hasMore => nextCursor != null;

  PagedList<T> _with({bool loading = false, bool failed = false}) => PagedList(
    items,
    nextCursor: nextCursor,
    loadingMore: loading,
    moreFailed: failed,
  );
}

/// Appends the next page. A failure keeps the list and waits for [retry], so
/// scrolling does not hammer a failing server. A list replaced meanwhile (a
/// refresh) wins over the page that was on its way.
Future<void> loadNextPage<T>(
  Ref ref, {
  required PagedList<T>? Function() read,
  required void Function(PagedList<T>) emit,
  required Future<MarketPage<T>> Function(String cursor) fetch,
  required String Function(T) id,
  bool retry = false,
}) async {
  final current = read();
  final cursor = current?.nextCursor;
  if (current == null || cursor == null || current.loadingMore) return;
  if (current.moreFailed && !retry) return;
  final loading = current._with(loading: true);
  emit(loading);
  bool replaced() => !ref.mounted || !identical(read(), loading);
  try {
    final next = await fetch(cursor);
    if (replaced()) return;
    final seen = {for (final item in current.items) id(item)};
    emit(
      PagedList(
        [
          ...current.items,
          for (final item in next.items)
            if (seen.add(id(item))) item,
        ],
        // A cursor that repeats would load the same page forever.
        nextCursor: next.nextCursor == cursor ? null : next.nextCursor,
      ),
    );
  } on Object {
    if (!replaced()) emit(current._with(failed: true));
  }
}

/// The Gateway when configured, otherwise the sample listings.
@Riverpod(keepAlive: true)
MarketRepository marketRepository(Ref ref) =>
    ref.watch(appConfigProvider).apiConfigured
    ? ApiMarketRepository(ref.watch(apiClientProvider))
    : PreviewMarketRepository();

@riverpod
Future<List<MarketAsset>> marketSearch(Ref ref, MarketFilter filter) =>
    ref.watch(marketRepositoryProvider).search(filter);

/// The Marketplace screen's list, one page at a time.
@riverpod
class MarketListing extends _$MarketListing {
  @override
  Future<PagedList<MarketAsset>> build(MarketFilter filter) async =>
      PagedList.first(await ref.watch(marketRepositoryProvider).browse(filter));

  Future<void> loadMore({bool retry = false}) => loadNextPage(
    ref,
    read: () => state.value,
    emit: (list) => state = AsyncData(list),
    fetch: (cursor) =>
        ref.read(marketRepositoryProvider).browse(filter, cursor: cursor),
    id: (asset) => asset.id,
    retry: retry,
  );
}

@riverpod
Future<MarketAsset> marketAsset(Ref ref, String id) =>
    ref.watch(marketRepositoryProvider).asset(id);

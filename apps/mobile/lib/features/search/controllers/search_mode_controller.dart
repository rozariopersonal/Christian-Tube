import 'package:flutter/foundation.dart';

enum SearchEntry { videos, shorts }

@immutable
class SearchModeState {
  final bool momentsSelected;
  final bool submittedMoments;
  final String submittedQuery;

  const SearchModeState({
    this.momentsSelected = false,
    this.submittedMoments = false,
    this.submittedQuery = '',
  });
}

class SearchModeController extends ChangeNotifier {
  SearchModeState _state;
  SearchModeState get state => _state;

  SearchModeController({String initialQuery = ''})
      : _state = SearchModeState(submittedQuery: initialQuery);

  void selectMoments(bool selected) {
    _state = SearchModeState(
      momentsSelected: selected,
      submittedMoments: _state.submittedMoments,
    );
    notifyListeners();
  }

  void submit(String query) {
    _state = SearchModeState(
      momentsSelected: _state.momentsSelected,
      submittedMoments: _state.momentsSelected,
      submittedQuery: query,
    );
    notifyListeners();
  }

  void clear() {
    _state = SearchModeState(
      momentsSelected: _state.momentsSelected,
      submittedMoments: _state.submittedMoments,
    );
    notifyListeners();
  }
}

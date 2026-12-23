import 'package:dio/dio.dart';

/// Use the legacy route only when the current route is unavailable.
Future<Response<dynamic>> getWithLegacyFallback(
  Dio dio,
  String path,
  String legacyPath, {
  Map<String, dynamic>? queryParameters,
}) async {
  try {
    return await dio.get(path, queryParameters: queryParameters);
  } on DioException catch (error) {
    if (error.response?.statusCode != 404) rethrow;
    return dio.get(legacyPath, queryParameters: queryParameters);
  }
}

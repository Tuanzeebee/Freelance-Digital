// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'me.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// dart format off
T _$identity<T>(T value) => value;
/// @nodoc
mixin _$Me {

 String get accountId; String get email; String get displayName; String? get username; String? get avatarUrl; List<String> get roles; List<LinkedWallet> get wallets; DateTime? get createdAt; DateTime? get onboardingCompletedAt; String? get termsAcceptedVersion;/// The server reports `terms_accepted_version` (empty until accepted).
/// A server without it cannot record an acceptance, so nothing is gated.
 bool get termsSupported; List<String> get toursSeen;
/// Create a copy of Me
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$MeCopyWith<Me> get copyWith => _$MeCopyWithImpl<Me>(this as Me, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Me&&(identical(other.accountId, accountId) || other.accountId == accountId)&&(identical(other.email, email) || other.email == email)&&(identical(other.displayName, displayName) || other.displayName == displayName)&&(identical(other.username, username) || other.username == username)&&(identical(other.avatarUrl, avatarUrl) || other.avatarUrl == avatarUrl)&&const DeepCollectionEquality().equals(other.roles, roles)&&const DeepCollectionEquality().equals(other.wallets, wallets)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.onboardingCompletedAt, onboardingCompletedAt) || other.onboardingCompletedAt == onboardingCompletedAt)&&(identical(other.termsAcceptedVersion, termsAcceptedVersion) || other.termsAcceptedVersion == termsAcceptedVersion)&&(identical(other.termsSupported, termsSupported) || other.termsSupported == termsSupported)&&const DeepCollectionEquality().equals(other.toursSeen, toursSeen));
}


@override
int get hashCode => Object.hash(runtimeType,accountId,email,displayName,username,avatarUrl,const DeepCollectionEquality().hash(roles),const DeepCollectionEquality().hash(wallets),createdAt,onboardingCompletedAt,termsAcceptedVersion,termsSupported,const DeepCollectionEquality().hash(toursSeen));

@override
String toString() {
  return 'Me(accountId: $accountId, email: $email, displayName: $displayName, username: $username, avatarUrl: $avatarUrl, roles: $roles, wallets: $wallets, createdAt: $createdAt, onboardingCompletedAt: $onboardingCompletedAt, termsAcceptedVersion: $termsAcceptedVersion, termsSupported: $termsSupported, toursSeen: $toursSeen)';
}


}

/// @nodoc
abstract mixin class $MeCopyWith<$Res>  {
  factory $MeCopyWith(Me value, $Res Function(Me) _then) = _$MeCopyWithImpl;
@useResult
$Res call({
 String accountId, String email, String displayName, String? username, String? avatarUrl, List<String> roles, List<LinkedWallet> wallets, DateTime? createdAt, DateTime? onboardingCompletedAt, String? termsAcceptedVersion, bool termsSupported, List<String> toursSeen
});




}
/// @nodoc
class _$MeCopyWithImpl<$Res>
    implements $MeCopyWith<$Res> {
  _$MeCopyWithImpl(this._self, this._then);

  final Me _self;
  final $Res Function(Me) _then;

/// Create a copy of Me
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? accountId = null,Object? email = null,Object? displayName = null,Object? username = freezed,Object? avatarUrl = freezed,Object? roles = null,Object? wallets = null,Object? createdAt = freezed,Object? onboardingCompletedAt = freezed,Object? termsAcceptedVersion = freezed,Object? termsSupported = null,Object? toursSeen = null,}) {
  return _then(_self.copyWith(
accountId: null == accountId ? _self.accountId : accountId // ignore: cast_nullable_to_non_nullable
as String,email: null == email ? _self.email : email // ignore: cast_nullable_to_non_nullable
as String,displayName: null == displayName ? _self.displayName : displayName // ignore: cast_nullable_to_non_nullable
as String,username: freezed == username ? _self.username : username // ignore: cast_nullable_to_non_nullable
as String?,avatarUrl: freezed == avatarUrl ? _self.avatarUrl : avatarUrl // ignore: cast_nullable_to_non_nullable
as String?,roles: null == roles ? _self.roles : roles // ignore: cast_nullable_to_non_nullable
as List<String>,wallets: null == wallets ? _self.wallets : wallets // ignore: cast_nullable_to_non_nullable
as List<LinkedWallet>,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,onboardingCompletedAt: freezed == onboardingCompletedAt ? _self.onboardingCompletedAt : onboardingCompletedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,termsAcceptedVersion: freezed == termsAcceptedVersion ? _self.termsAcceptedVersion : termsAcceptedVersion // ignore: cast_nullable_to_non_nullable
as String?,termsSupported: null == termsSupported ? _self.termsSupported : termsSupported // ignore: cast_nullable_to_non_nullable
as bool,toursSeen: null == toursSeen ? _self.toursSeen : toursSeen // ignore: cast_nullable_to_non_nullable
as List<String>,
  ));
}

}


/// Adds pattern-matching-related methods to [Me].
extension MePatterns on Me {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Me value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Me() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Me value)  $default,){
final _that = this;
switch (_that) {
case _Me():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Me value)?  $default,){
final _that = this;
switch (_that) {
case _Me() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String accountId,  String email,  String displayName,  String? username,  String? avatarUrl,  List<String> roles,  List<LinkedWallet> wallets,  DateTime? createdAt,  DateTime? onboardingCompletedAt,  String? termsAcceptedVersion,  bool termsSupported,  List<String> toursSeen)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Me() when $default != null:
return $default(_that.accountId,_that.email,_that.displayName,_that.username,_that.avatarUrl,_that.roles,_that.wallets,_that.createdAt,_that.onboardingCompletedAt,_that.termsAcceptedVersion,_that.termsSupported,_that.toursSeen);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String accountId,  String email,  String displayName,  String? username,  String? avatarUrl,  List<String> roles,  List<LinkedWallet> wallets,  DateTime? createdAt,  DateTime? onboardingCompletedAt,  String? termsAcceptedVersion,  bool termsSupported,  List<String> toursSeen)  $default,) {final _that = this;
switch (_that) {
case _Me():
return $default(_that.accountId,_that.email,_that.displayName,_that.username,_that.avatarUrl,_that.roles,_that.wallets,_that.createdAt,_that.onboardingCompletedAt,_that.termsAcceptedVersion,_that.termsSupported,_that.toursSeen);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String accountId,  String email,  String displayName,  String? username,  String? avatarUrl,  List<String> roles,  List<LinkedWallet> wallets,  DateTime? createdAt,  DateTime? onboardingCompletedAt,  String? termsAcceptedVersion,  bool termsSupported,  List<String> toursSeen)?  $default,) {final _that = this;
switch (_that) {
case _Me() when $default != null:
return $default(_that.accountId,_that.email,_that.displayName,_that.username,_that.avatarUrl,_that.roles,_that.wallets,_that.createdAt,_that.onboardingCompletedAt,_that.termsAcceptedVersion,_that.termsSupported,_that.toursSeen);case _:
  return null;

}
}

}

/// @nodoc


class _Me implements Me {
  const _Me({required this.accountId, required this.email, required this.displayName, this.username, this.avatarUrl, final  List<String> roles = const <String>[], final  List<LinkedWallet> wallets = const <LinkedWallet>[], this.createdAt, this.onboardingCompletedAt, this.termsAcceptedVersion, this.termsSupported = true, final  List<String> toursSeen = const <String>[]}): _roles = roles,_wallets = wallets,_toursSeen = toursSeen;
  

@override final  String accountId;
@override final  String email;
@override final  String displayName;
@override final  String? username;
@override final  String? avatarUrl;
 final  List<String> _roles;
@override@JsonKey() List<String> get roles {
  if (_roles is EqualUnmodifiableListView) return _roles;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_roles);
}

 final  List<LinkedWallet> _wallets;
@override@JsonKey() List<LinkedWallet> get wallets {
  if (_wallets is EqualUnmodifiableListView) return _wallets;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_wallets);
}

@override final  DateTime? createdAt;
@override final  DateTime? onboardingCompletedAt;
@override final  String? termsAcceptedVersion;
/// The server reports `terms_accepted_version` (empty until accepted).
/// A server without it cannot record an acceptance, so nothing is gated.
@override@JsonKey() final  bool termsSupported;
 final  List<String> _toursSeen;
@override@JsonKey() List<String> get toursSeen {
  if (_toursSeen is EqualUnmodifiableListView) return _toursSeen;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_toursSeen);
}


/// Create a copy of Me
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$MeCopyWith<_Me> get copyWith => __$MeCopyWithImpl<_Me>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Me&&(identical(other.accountId, accountId) || other.accountId == accountId)&&(identical(other.email, email) || other.email == email)&&(identical(other.displayName, displayName) || other.displayName == displayName)&&(identical(other.username, username) || other.username == username)&&(identical(other.avatarUrl, avatarUrl) || other.avatarUrl == avatarUrl)&&const DeepCollectionEquality().equals(other._roles, _roles)&&const DeepCollectionEquality().equals(other._wallets, _wallets)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.onboardingCompletedAt, onboardingCompletedAt) || other.onboardingCompletedAt == onboardingCompletedAt)&&(identical(other.termsAcceptedVersion, termsAcceptedVersion) || other.termsAcceptedVersion == termsAcceptedVersion)&&(identical(other.termsSupported, termsSupported) || other.termsSupported == termsSupported)&&const DeepCollectionEquality().equals(other._toursSeen, _toursSeen));
}


@override
int get hashCode => Object.hash(runtimeType,accountId,email,displayName,username,avatarUrl,const DeepCollectionEquality().hash(_roles),const DeepCollectionEquality().hash(_wallets),createdAt,onboardingCompletedAt,termsAcceptedVersion,termsSupported,const DeepCollectionEquality().hash(_toursSeen));

@override
String toString() {
  return 'Me(accountId: $accountId, email: $email, displayName: $displayName, username: $username, avatarUrl: $avatarUrl, roles: $roles, wallets: $wallets, createdAt: $createdAt, onboardingCompletedAt: $onboardingCompletedAt, termsAcceptedVersion: $termsAcceptedVersion, termsSupported: $termsSupported, toursSeen: $toursSeen)';
}


}

/// @nodoc
abstract mixin class _$MeCopyWith<$Res> implements $MeCopyWith<$Res> {
  factory _$MeCopyWith(_Me value, $Res Function(_Me) _then) = __$MeCopyWithImpl;
@override @useResult
$Res call({
 String accountId, String email, String displayName, String? username, String? avatarUrl, List<String> roles, List<LinkedWallet> wallets, DateTime? createdAt, DateTime? onboardingCompletedAt, String? termsAcceptedVersion, bool termsSupported, List<String> toursSeen
});




}
/// @nodoc
class __$MeCopyWithImpl<$Res>
    implements _$MeCopyWith<$Res> {
  __$MeCopyWithImpl(this._self, this._then);

  final _Me _self;
  final $Res Function(_Me) _then;

/// Create a copy of Me
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? accountId = null,Object? email = null,Object? displayName = null,Object? username = freezed,Object? avatarUrl = freezed,Object? roles = null,Object? wallets = null,Object? createdAt = freezed,Object? onboardingCompletedAt = freezed,Object? termsAcceptedVersion = freezed,Object? termsSupported = null,Object? toursSeen = null,}) {
  return _then(_Me(
accountId: null == accountId ? _self.accountId : accountId // ignore: cast_nullable_to_non_nullable
as String,email: null == email ? _self.email : email // ignore: cast_nullable_to_non_nullable
as String,displayName: null == displayName ? _self.displayName : displayName // ignore: cast_nullable_to_non_nullable
as String,username: freezed == username ? _self.username : username // ignore: cast_nullable_to_non_nullable
as String?,avatarUrl: freezed == avatarUrl ? _self.avatarUrl : avatarUrl // ignore: cast_nullable_to_non_nullable
as String?,roles: null == roles ? _self._roles : roles // ignore: cast_nullable_to_non_nullable
as List<String>,wallets: null == wallets ? _self._wallets : wallets // ignore: cast_nullable_to_non_nullable
as List<LinkedWallet>,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,onboardingCompletedAt: freezed == onboardingCompletedAt ? _self.onboardingCompletedAt : onboardingCompletedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,termsAcceptedVersion: freezed == termsAcceptedVersion ? _self.termsAcceptedVersion : termsAcceptedVersion // ignore: cast_nullable_to_non_nullable
as String?,termsSupported: null == termsSupported ? _self.termsSupported : termsSupported // ignore: cast_nullable_to_non_nullable
as bool,toursSeen: null == toursSeen ? _self._toursSeen : toursSeen // ignore: cast_nullable_to_non_nullable
as List<String>,
  ));
}


}

/// @nodoc
mixin _$LinkedWallet {

 String get id;/// Lowercase, as web compares addresses.
 String get address; String? get type; bool get primary; DateTime? get linkedAt;
/// Create a copy of LinkedWallet
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$LinkedWalletCopyWith<LinkedWallet> get copyWith => _$LinkedWalletCopyWithImpl<LinkedWallet>(this as LinkedWallet, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is LinkedWallet&&(identical(other.id, id) || other.id == id)&&(identical(other.address, address) || other.address == address)&&(identical(other.type, type) || other.type == type)&&(identical(other.primary, primary) || other.primary == primary)&&(identical(other.linkedAt, linkedAt) || other.linkedAt == linkedAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,address,type,primary,linkedAt);

@override
String toString() {
  return 'LinkedWallet(id: $id, address: $address, type: $type, primary: $primary, linkedAt: $linkedAt)';
}


}

/// @nodoc
abstract mixin class $LinkedWalletCopyWith<$Res>  {
  factory $LinkedWalletCopyWith(LinkedWallet value, $Res Function(LinkedWallet) _then) = _$LinkedWalletCopyWithImpl;
@useResult
$Res call({
 String id, String address, String? type, bool primary, DateTime? linkedAt
});




}
/// @nodoc
class _$LinkedWalletCopyWithImpl<$Res>
    implements $LinkedWalletCopyWith<$Res> {
  _$LinkedWalletCopyWithImpl(this._self, this._then);

  final LinkedWallet _self;
  final $Res Function(LinkedWallet) _then;

/// Create a copy of LinkedWallet
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? address = null,Object? type = freezed,Object? primary = null,Object? linkedAt = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,address: null == address ? _self.address : address // ignore: cast_nullable_to_non_nullable
as String,type: freezed == type ? _self.type : type // ignore: cast_nullable_to_non_nullable
as String?,primary: null == primary ? _self.primary : primary // ignore: cast_nullable_to_non_nullable
as bool,linkedAt: freezed == linkedAt ? _self.linkedAt : linkedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [LinkedWallet].
extension LinkedWalletPatterns on LinkedWallet {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _LinkedWallet value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _LinkedWallet() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _LinkedWallet value)  $default,){
final _that = this;
switch (_that) {
case _LinkedWallet():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _LinkedWallet value)?  $default,){
final _that = this;
switch (_that) {
case _LinkedWallet() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String address,  String? type,  bool primary,  DateTime? linkedAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _LinkedWallet() when $default != null:
return $default(_that.id,_that.address,_that.type,_that.primary,_that.linkedAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String address,  String? type,  bool primary,  DateTime? linkedAt)  $default,) {final _that = this;
switch (_that) {
case _LinkedWallet():
return $default(_that.id,_that.address,_that.type,_that.primary,_that.linkedAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String address,  String? type,  bool primary,  DateTime? linkedAt)?  $default,) {final _that = this;
switch (_that) {
case _LinkedWallet() when $default != null:
return $default(_that.id,_that.address,_that.type,_that.primary,_that.linkedAt);case _:
  return null;

}
}

}

/// @nodoc


class _LinkedWallet implements LinkedWallet {
  const _LinkedWallet({required this.id, required this.address, this.type, this.primary = false, this.linkedAt});
  

@override final  String id;
/// Lowercase, as web compares addresses.
@override final  String address;
@override final  String? type;
@override@JsonKey() final  bool primary;
@override final  DateTime? linkedAt;

/// Create a copy of LinkedWallet
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$LinkedWalletCopyWith<_LinkedWallet> get copyWith => __$LinkedWalletCopyWithImpl<_LinkedWallet>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _LinkedWallet&&(identical(other.id, id) || other.id == id)&&(identical(other.address, address) || other.address == address)&&(identical(other.type, type) || other.type == type)&&(identical(other.primary, primary) || other.primary == primary)&&(identical(other.linkedAt, linkedAt) || other.linkedAt == linkedAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,address,type,primary,linkedAt);

@override
String toString() {
  return 'LinkedWallet(id: $id, address: $address, type: $type, primary: $primary, linkedAt: $linkedAt)';
}


}

/// @nodoc
abstract mixin class _$LinkedWalletCopyWith<$Res> implements $LinkedWalletCopyWith<$Res> {
  factory _$LinkedWalletCopyWith(_LinkedWallet value, $Res Function(_LinkedWallet) _then) = __$LinkedWalletCopyWithImpl;
@override @useResult
$Res call({
 String id, String address, String? type, bool primary, DateTime? linkedAt
});




}
/// @nodoc
class __$LinkedWalletCopyWithImpl<$Res>
    implements _$LinkedWalletCopyWith<$Res> {
  __$LinkedWalletCopyWithImpl(this._self, this._then);

  final _LinkedWallet _self;
  final $Res Function(_LinkedWallet) _then;

/// Create a copy of LinkedWallet
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? address = null,Object? type = freezed,Object? primary = null,Object? linkedAt = freezed,}) {
  return _then(_LinkedWallet(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,address: null == address ? _self.address : address // ignore: cast_nullable_to_non_nullable
as String,type: freezed == type ? _self.type : type // ignore: cast_nullable_to_non_nullable
as String?,primary: null == primary ? _self.primary : primary // ignore: cast_nullable_to_non_nullable
as bool,linkedAt: freezed == linkedAt ? _self.linkedAt : linkedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

// dart format on

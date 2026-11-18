// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'profile_models.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// dart format off
T _$identity<T>(T value) => value;
/// @nodoc
mixin _$Profile {

 String get username; String? get id; String? get displayName; String? get headline; String? get bio; String? get country; String? get location; String? get timezone; String? get contactEmail; String? get github; String? get twitter; String? get telegram; String? get portfolioUrl;/// An `https` URL, or a bundled sample image name in the demo.
 String? get avatarUrl; String? get kycStatus; bool get kycVerified; double get ratingAvg; int get ratingCount; List<ProfileSkill> get skills; DateTime? get createdAt;
/// Create a copy of Profile
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ProfileCopyWith<Profile> get copyWith => _$ProfileCopyWithImpl<Profile>(this as Profile, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Profile&&(identical(other.username, username) || other.username == username)&&(identical(other.id, id) || other.id == id)&&(identical(other.displayName, displayName) || other.displayName == displayName)&&(identical(other.headline, headline) || other.headline == headline)&&(identical(other.bio, bio) || other.bio == bio)&&(identical(other.country, country) || other.country == country)&&(identical(other.location, location) || other.location == location)&&(identical(other.timezone, timezone) || other.timezone == timezone)&&(identical(other.contactEmail, contactEmail) || other.contactEmail == contactEmail)&&(identical(other.github, github) || other.github == github)&&(identical(other.twitter, twitter) || other.twitter == twitter)&&(identical(other.telegram, telegram) || other.telegram == telegram)&&(identical(other.portfolioUrl, portfolioUrl) || other.portfolioUrl == portfolioUrl)&&(identical(other.avatarUrl, avatarUrl) || other.avatarUrl == avatarUrl)&&(identical(other.kycStatus, kycStatus) || other.kycStatus == kycStatus)&&(identical(other.kycVerified, kycVerified) || other.kycVerified == kycVerified)&&(identical(other.ratingAvg, ratingAvg) || other.ratingAvg == ratingAvg)&&(identical(other.ratingCount, ratingCount) || other.ratingCount == ratingCount)&&const DeepCollectionEquality().equals(other.skills, skills)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt));
}


@override
int get hashCode => Object.hashAll([runtimeType,username,id,displayName,headline,bio,country,location,timezone,contactEmail,github,twitter,telegram,portfolioUrl,avatarUrl,kycStatus,kycVerified,ratingAvg,ratingCount,const DeepCollectionEquality().hash(skills),createdAt]);

@override
String toString() {
  return 'Profile(username: $username, id: $id, displayName: $displayName, headline: $headline, bio: $bio, country: $country, location: $location, timezone: $timezone, contactEmail: $contactEmail, github: $github, twitter: $twitter, telegram: $telegram, portfolioUrl: $portfolioUrl, avatarUrl: $avatarUrl, kycStatus: $kycStatus, kycVerified: $kycVerified, ratingAvg: $ratingAvg, ratingCount: $ratingCount, skills: $skills, createdAt: $createdAt)';
}


}

/// @nodoc
abstract mixin class $ProfileCopyWith<$Res>  {
  factory $ProfileCopyWith(Profile value, $Res Function(Profile) _then) = _$ProfileCopyWithImpl;
@useResult
$Res call({
 String username, String? id, String? displayName, String? headline, String? bio, String? country, String? location, String? timezone, String? contactEmail, String? github, String? twitter, String? telegram, String? portfolioUrl, String? avatarUrl, String? kycStatus, bool kycVerified, double ratingAvg, int ratingCount, List<ProfileSkill> skills, DateTime? createdAt
});




}
/// @nodoc
class _$ProfileCopyWithImpl<$Res>
    implements $ProfileCopyWith<$Res> {
  _$ProfileCopyWithImpl(this._self, this._then);

  final Profile _self;
  final $Res Function(Profile) _then;

/// Create a copy of Profile
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? username = null,Object? id = freezed,Object? displayName = freezed,Object? headline = freezed,Object? bio = freezed,Object? country = freezed,Object? location = freezed,Object? timezone = freezed,Object? contactEmail = freezed,Object? github = freezed,Object? twitter = freezed,Object? telegram = freezed,Object? portfolioUrl = freezed,Object? avatarUrl = freezed,Object? kycStatus = freezed,Object? kycVerified = null,Object? ratingAvg = null,Object? ratingCount = null,Object? skills = null,Object? createdAt = freezed,}) {
  return _then(_self.copyWith(
username: null == username ? _self.username : username // ignore: cast_nullable_to_non_nullable
as String,id: freezed == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String?,displayName: freezed == displayName ? _self.displayName : displayName // ignore: cast_nullable_to_non_nullable
as String?,headline: freezed == headline ? _self.headline : headline // ignore: cast_nullable_to_non_nullable
as String?,bio: freezed == bio ? _self.bio : bio // ignore: cast_nullable_to_non_nullable
as String?,country: freezed == country ? _self.country : country // ignore: cast_nullable_to_non_nullable
as String?,location: freezed == location ? _self.location : location // ignore: cast_nullable_to_non_nullable
as String?,timezone: freezed == timezone ? _self.timezone : timezone // ignore: cast_nullable_to_non_nullable
as String?,contactEmail: freezed == contactEmail ? _self.contactEmail : contactEmail // ignore: cast_nullable_to_non_nullable
as String?,github: freezed == github ? _self.github : github // ignore: cast_nullable_to_non_nullable
as String?,twitter: freezed == twitter ? _self.twitter : twitter // ignore: cast_nullable_to_non_nullable
as String?,telegram: freezed == telegram ? _self.telegram : telegram // ignore: cast_nullable_to_non_nullable
as String?,portfolioUrl: freezed == portfolioUrl ? _self.portfolioUrl : portfolioUrl // ignore: cast_nullable_to_non_nullable
as String?,avatarUrl: freezed == avatarUrl ? _self.avatarUrl : avatarUrl // ignore: cast_nullable_to_non_nullable
as String?,kycStatus: freezed == kycStatus ? _self.kycStatus : kycStatus // ignore: cast_nullable_to_non_nullable
as String?,kycVerified: null == kycVerified ? _self.kycVerified : kycVerified // ignore: cast_nullable_to_non_nullable
as bool,ratingAvg: null == ratingAvg ? _self.ratingAvg : ratingAvg // ignore: cast_nullable_to_non_nullable
as double,ratingCount: null == ratingCount ? _self.ratingCount : ratingCount // ignore: cast_nullable_to_non_nullable
as int,skills: null == skills ? _self.skills : skills // ignore: cast_nullable_to_non_nullable
as List<ProfileSkill>,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [Profile].
extension ProfilePatterns on Profile {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Profile value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Profile() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Profile value)  $default,){
final _that = this;
switch (_that) {
case _Profile():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Profile value)?  $default,){
final _that = this;
switch (_that) {
case _Profile() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String username,  String? id,  String? displayName,  String? headline,  String? bio,  String? country,  String? location,  String? timezone,  String? contactEmail,  String? github,  String? twitter,  String? telegram,  String? portfolioUrl,  String? avatarUrl,  String? kycStatus,  bool kycVerified,  double ratingAvg,  int ratingCount,  List<ProfileSkill> skills,  DateTime? createdAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Profile() when $default != null:
return $default(_that.username,_that.id,_that.displayName,_that.headline,_that.bio,_that.country,_that.location,_that.timezone,_that.contactEmail,_that.github,_that.twitter,_that.telegram,_that.portfolioUrl,_that.avatarUrl,_that.kycStatus,_that.kycVerified,_that.ratingAvg,_that.ratingCount,_that.skills,_that.createdAt);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String username,  String? id,  String? displayName,  String? headline,  String? bio,  String? country,  String? location,  String? timezone,  String? contactEmail,  String? github,  String? twitter,  String? telegram,  String? portfolioUrl,  String? avatarUrl,  String? kycStatus,  bool kycVerified,  double ratingAvg,  int ratingCount,  List<ProfileSkill> skills,  DateTime? createdAt)  $default,) {final _that = this;
switch (_that) {
case _Profile():
return $default(_that.username,_that.id,_that.displayName,_that.headline,_that.bio,_that.country,_that.location,_that.timezone,_that.contactEmail,_that.github,_that.twitter,_that.telegram,_that.portfolioUrl,_that.avatarUrl,_that.kycStatus,_that.kycVerified,_that.ratingAvg,_that.ratingCount,_that.skills,_that.createdAt);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String username,  String? id,  String? displayName,  String? headline,  String? bio,  String? country,  String? location,  String? timezone,  String? contactEmail,  String? github,  String? twitter,  String? telegram,  String? portfolioUrl,  String? avatarUrl,  String? kycStatus,  bool kycVerified,  double ratingAvg,  int ratingCount,  List<ProfileSkill> skills,  DateTime? createdAt)?  $default,) {final _that = this;
switch (_that) {
case _Profile() when $default != null:
return $default(_that.username,_that.id,_that.displayName,_that.headline,_that.bio,_that.country,_that.location,_that.timezone,_that.contactEmail,_that.github,_that.twitter,_that.telegram,_that.portfolioUrl,_that.avatarUrl,_that.kycStatus,_that.kycVerified,_that.ratingAvg,_that.ratingCount,_that.skills,_that.createdAt);case _:
  return null;

}
}

}

/// @nodoc


class _Profile extends Profile {
  const _Profile({required this.username, this.id, this.displayName, this.headline, this.bio, this.country, this.location, this.timezone, this.contactEmail, this.github, this.twitter, this.telegram, this.portfolioUrl, this.avatarUrl, this.kycStatus, this.kycVerified = false, this.ratingAvg = 0, this.ratingCount = 0, final  List<ProfileSkill> skills = const <ProfileSkill>[], this.createdAt}): _skills = skills,super._();
  

@override final  String username;
@override final  String? id;
@override final  String? displayName;
@override final  String? headline;
@override final  String? bio;
@override final  String? country;
@override final  String? location;
@override final  String? timezone;
@override final  String? contactEmail;
@override final  String? github;
@override final  String? twitter;
@override final  String? telegram;
@override final  String? portfolioUrl;
/// An `https` URL, or a bundled sample image name in the demo.
@override final  String? avatarUrl;
@override final  String? kycStatus;
@override@JsonKey() final  bool kycVerified;
@override@JsonKey() final  double ratingAvg;
@override@JsonKey() final  int ratingCount;
 final  List<ProfileSkill> _skills;
@override@JsonKey() List<ProfileSkill> get skills {
  if (_skills is EqualUnmodifiableListView) return _skills;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_skills);
}

@override final  DateTime? createdAt;

/// Create a copy of Profile
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ProfileCopyWith<_Profile> get copyWith => __$ProfileCopyWithImpl<_Profile>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Profile&&(identical(other.username, username) || other.username == username)&&(identical(other.id, id) || other.id == id)&&(identical(other.displayName, displayName) || other.displayName == displayName)&&(identical(other.headline, headline) || other.headline == headline)&&(identical(other.bio, bio) || other.bio == bio)&&(identical(other.country, country) || other.country == country)&&(identical(other.location, location) || other.location == location)&&(identical(other.timezone, timezone) || other.timezone == timezone)&&(identical(other.contactEmail, contactEmail) || other.contactEmail == contactEmail)&&(identical(other.github, github) || other.github == github)&&(identical(other.twitter, twitter) || other.twitter == twitter)&&(identical(other.telegram, telegram) || other.telegram == telegram)&&(identical(other.portfolioUrl, portfolioUrl) || other.portfolioUrl == portfolioUrl)&&(identical(other.avatarUrl, avatarUrl) || other.avatarUrl == avatarUrl)&&(identical(other.kycStatus, kycStatus) || other.kycStatus == kycStatus)&&(identical(other.kycVerified, kycVerified) || other.kycVerified == kycVerified)&&(identical(other.ratingAvg, ratingAvg) || other.ratingAvg == ratingAvg)&&(identical(other.ratingCount, ratingCount) || other.ratingCount == ratingCount)&&const DeepCollectionEquality().equals(other._skills, _skills)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt));
}


@override
int get hashCode => Object.hashAll([runtimeType,username,id,displayName,headline,bio,country,location,timezone,contactEmail,github,twitter,telegram,portfolioUrl,avatarUrl,kycStatus,kycVerified,ratingAvg,ratingCount,const DeepCollectionEquality().hash(_skills),createdAt]);

@override
String toString() {
  return 'Profile(username: $username, id: $id, displayName: $displayName, headline: $headline, bio: $bio, country: $country, location: $location, timezone: $timezone, contactEmail: $contactEmail, github: $github, twitter: $twitter, telegram: $telegram, portfolioUrl: $portfolioUrl, avatarUrl: $avatarUrl, kycStatus: $kycStatus, kycVerified: $kycVerified, ratingAvg: $ratingAvg, ratingCount: $ratingCount, skills: $skills, createdAt: $createdAt)';
}


}

/// @nodoc
abstract mixin class _$ProfileCopyWith<$Res> implements $ProfileCopyWith<$Res> {
  factory _$ProfileCopyWith(_Profile value, $Res Function(_Profile) _then) = __$ProfileCopyWithImpl;
@override @useResult
$Res call({
 String username, String? id, String? displayName, String? headline, String? bio, String? country, String? location, String? timezone, String? contactEmail, String? github, String? twitter, String? telegram, String? portfolioUrl, String? avatarUrl, String? kycStatus, bool kycVerified, double ratingAvg, int ratingCount, List<ProfileSkill> skills, DateTime? createdAt
});




}
/// @nodoc
class __$ProfileCopyWithImpl<$Res>
    implements _$ProfileCopyWith<$Res> {
  __$ProfileCopyWithImpl(this._self, this._then);

  final _Profile _self;
  final $Res Function(_Profile) _then;

/// Create a copy of Profile
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? username = null,Object? id = freezed,Object? displayName = freezed,Object? headline = freezed,Object? bio = freezed,Object? country = freezed,Object? location = freezed,Object? timezone = freezed,Object? contactEmail = freezed,Object? github = freezed,Object? twitter = freezed,Object? telegram = freezed,Object? portfolioUrl = freezed,Object? avatarUrl = freezed,Object? kycStatus = freezed,Object? kycVerified = null,Object? ratingAvg = null,Object? ratingCount = null,Object? skills = null,Object? createdAt = freezed,}) {
  return _then(_Profile(
username: null == username ? _self.username : username // ignore: cast_nullable_to_non_nullable
as String,id: freezed == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String?,displayName: freezed == displayName ? _self.displayName : displayName // ignore: cast_nullable_to_non_nullable
as String?,headline: freezed == headline ? _self.headline : headline // ignore: cast_nullable_to_non_nullable
as String?,bio: freezed == bio ? _self.bio : bio // ignore: cast_nullable_to_non_nullable
as String?,country: freezed == country ? _self.country : country // ignore: cast_nullable_to_non_nullable
as String?,location: freezed == location ? _self.location : location // ignore: cast_nullable_to_non_nullable
as String?,timezone: freezed == timezone ? _self.timezone : timezone // ignore: cast_nullable_to_non_nullable
as String?,contactEmail: freezed == contactEmail ? _self.contactEmail : contactEmail // ignore: cast_nullable_to_non_nullable
as String?,github: freezed == github ? _self.github : github // ignore: cast_nullable_to_non_nullable
as String?,twitter: freezed == twitter ? _self.twitter : twitter // ignore: cast_nullable_to_non_nullable
as String?,telegram: freezed == telegram ? _self.telegram : telegram // ignore: cast_nullable_to_non_nullable
as String?,portfolioUrl: freezed == portfolioUrl ? _self.portfolioUrl : portfolioUrl // ignore: cast_nullable_to_non_nullable
as String?,avatarUrl: freezed == avatarUrl ? _self.avatarUrl : avatarUrl // ignore: cast_nullable_to_non_nullable
as String?,kycStatus: freezed == kycStatus ? _self.kycStatus : kycStatus // ignore: cast_nullable_to_non_nullable
as String?,kycVerified: null == kycVerified ? _self.kycVerified : kycVerified // ignore: cast_nullable_to_non_nullable
as bool,ratingAvg: null == ratingAvg ? _self.ratingAvg : ratingAvg // ignore: cast_nullable_to_non_nullable
as double,ratingCount: null == ratingCount ? _self.ratingCount : ratingCount // ignore: cast_nullable_to_non_nullable
as int,skills: null == skills ? _self._skills : skills // ignore: cast_nullable_to_non_nullable
as List<ProfileSkill>,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

/// @nodoc
mixin _$ProfileSkill {

 String get skillId; String get name; String? get category; String? get level; int? get years; String get status;
/// Create a copy of ProfileSkill
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ProfileSkillCopyWith<ProfileSkill> get copyWith => _$ProfileSkillCopyWithImpl<ProfileSkill>(this as ProfileSkill, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ProfileSkill&&(identical(other.skillId, skillId) || other.skillId == skillId)&&(identical(other.name, name) || other.name == name)&&(identical(other.category, category) || other.category == category)&&(identical(other.level, level) || other.level == level)&&(identical(other.years, years) || other.years == years)&&(identical(other.status, status) || other.status == status));
}


@override
int get hashCode => Object.hash(runtimeType,skillId,name,category,level,years,status);

@override
String toString() {
  return 'ProfileSkill(skillId: $skillId, name: $name, category: $category, level: $level, years: $years, status: $status)';
}


}

/// @nodoc
abstract mixin class $ProfileSkillCopyWith<$Res>  {
  factory $ProfileSkillCopyWith(ProfileSkill value, $Res Function(ProfileSkill) _then) = _$ProfileSkillCopyWithImpl;
@useResult
$Res call({
 String skillId, String name, String? category, String? level, int? years, String status
});




}
/// @nodoc
class _$ProfileSkillCopyWithImpl<$Res>
    implements $ProfileSkillCopyWith<$Res> {
  _$ProfileSkillCopyWithImpl(this._self, this._then);

  final ProfileSkill _self;
  final $Res Function(ProfileSkill) _then;

/// Create a copy of ProfileSkill
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? skillId = null,Object? name = null,Object? category = freezed,Object? level = freezed,Object? years = freezed,Object? status = null,}) {
  return _then(_self.copyWith(
skillId: null == skillId ? _self.skillId : skillId // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,category: freezed == category ? _self.category : category // ignore: cast_nullable_to_non_nullable
as String?,level: freezed == level ? _self.level : level // ignore: cast_nullable_to_non_nullable
as String?,years: freezed == years ? _self.years : years // ignore: cast_nullable_to_non_nullable
as int?,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as String,
  ));
}

}


/// Adds pattern-matching-related methods to [ProfileSkill].
extension ProfileSkillPatterns on ProfileSkill {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ProfileSkill value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ProfileSkill() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ProfileSkill value)  $default,){
final _that = this;
switch (_that) {
case _ProfileSkill():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ProfileSkill value)?  $default,){
final _that = this;
switch (_that) {
case _ProfileSkill() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String skillId,  String name,  String? category,  String? level,  int? years,  String status)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ProfileSkill() when $default != null:
return $default(_that.skillId,_that.name,_that.category,_that.level,_that.years,_that.status);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String skillId,  String name,  String? category,  String? level,  int? years,  String status)  $default,) {final _that = this;
switch (_that) {
case _ProfileSkill():
return $default(_that.skillId,_that.name,_that.category,_that.level,_that.years,_that.status);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String skillId,  String name,  String? category,  String? level,  int? years,  String status)?  $default,) {final _that = this;
switch (_that) {
case _ProfileSkill() when $default != null:
return $default(_that.skillId,_that.name,_that.category,_that.level,_that.years,_that.status);case _:
  return null;

}
}

}

/// @nodoc


class _ProfileSkill extends ProfileSkill {
  const _ProfileSkill({required this.skillId, required this.name, this.category, this.level, this.years, this.status = 'active'}): super._();
  

@override final  String skillId;
@override final  String name;
@override final  String? category;
@override final  String? level;
@override final  int? years;
@override@JsonKey() final  String status;

/// Create a copy of ProfileSkill
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ProfileSkillCopyWith<_ProfileSkill> get copyWith => __$ProfileSkillCopyWithImpl<_ProfileSkill>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _ProfileSkill&&(identical(other.skillId, skillId) || other.skillId == skillId)&&(identical(other.name, name) || other.name == name)&&(identical(other.category, category) || other.category == category)&&(identical(other.level, level) || other.level == level)&&(identical(other.years, years) || other.years == years)&&(identical(other.status, status) || other.status == status));
}


@override
int get hashCode => Object.hash(runtimeType,skillId,name,category,level,years,status);

@override
String toString() {
  return 'ProfileSkill(skillId: $skillId, name: $name, category: $category, level: $level, years: $years, status: $status)';
}


}

/// @nodoc
abstract mixin class _$ProfileSkillCopyWith<$Res> implements $ProfileSkillCopyWith<$Res> {
  factory _$ProfileSkillCopyWith(_ProfileSkill value, $Res Function(_ProfileSkill) _then) = __$ProfileSkillCopyWithImpl;
@override @useResult
$Res call({
 String skillId, String name, String? category, String? level, int? years, String status
});




}
/// @nodoc
class __$ProfileSkillCopyWithImpl<$Res>
    implements _$ProfileSkillCopyWith<$Res> {
  __$ProfileSkillCopyWithImpl(this._self, this._then);

  final _ProfileSkill _self;
  final $Res Function(_ProfileSkill) _then;

/// Create a copy of ProfileSkill
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? skillId = null,Object? name = null,Object? category = freezed,Object? level = freezed,Object? years = freezed,Object? status = null,}) {
  return _then(_ProfileSkill(
skillId: null == skillId ? _self.skillId : skillId // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,category: freezed == category ? _self.category : category // ignore: cast_nullable_to_non_nullable
as String?,level: freezed == level ? _self.level : level // ignore: cast_nullable_to_non_nullable
as String?,years: freezed == years ? _self.years : years // ignore: cast_nullable_to_non_nullable
as int?,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as String,
  ));
}


}

/// @nodoc
mixin _$CatalogSkill {

 String get id; String get name; String get category;
/// Create a copy of CatalogSkill
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$CatalogSkillCopyWith<CatalogSkill> get copyWith => _$CatalogSkillCopyWithImpl<CatalogSkill>(this as CatalogSkill, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is CatalogSkill&&(identical(other.id, id) || other.id == id)&&(identical(other.name, name) || other.name == name)&&(identical(other.category, category) || other.category == category));
}


@override
int get hashCode => Object.hash(runtimeType,id,name,category);

@override
String toString() {
  return 'CatalogSkill(id: $id, name: $name, category: $category)';
}


}

/// @nodoc
abstract mixin class $CatalogSkillCopyWith<$Res>  {
  factory $CatalogSkillCopyWith(CatalogSkill value, $Res Function(CatalogSkill) _then) = _$CatalogSkillCopyWithImpl;
@useResult
$Res call({
 String id, String name, String category
});




}
/// @nodoc
class _$CatalogSkillCopyWithImpl<$Res>
    implements $CatalogSkillCopyWith<$Res> {
  _$CatalogSkillCopyWithImpl(this._self, this._then);

  final CatalogSkill _self;
  final $Res Function(CatalogSkill) _then;

/// Create a copy of CatalogSkill
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? name = null,Object? category = null,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,category: null == category ? _self.category : category // ignore: cast_nullable_to_non_nullable
as String,
  ));
}

}


/// Adds pattern-matching-related methods to [CatalogSkill].
extension CatalogSkillPatterns on CatalogSkill {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _CatalogSkill value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _CatalogSkill() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _CatalogSkill value)  $default,){
final _that = this;
switch (_that) {
case _CatalogSkill():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _CatalogSkill value)?  $default,){
final _that = this;
switch (_that) {
case _CatalogSkill() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String name,  String category)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _CatalogSkill() when $default != null:
return $default(_that.id,_that.name,_that.category);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String name,  String category)  $default,) {final _that = this;
switch (_that) {
case _CatalogSkill():
return $default(_that.id,_that.name,_that.category);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String name,  String category)?  $default,) {final _that = this;
switch (_that) {
case _CatalogSkill() when $default != null:
return $default(_that.id,_that.name,_that.category);case _:
  return null;

}
}

}

/// @nodoc


class _CatalogSkill implements CatalogSkill {
  const _CatalogSkill({required this.id, required this.name, required this.category});
  

@override final  String id;
@override final  String name;
@override final  String category;

/// Create a copy of CatalogSkill
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$CatalogSkillCopyWith<_CatalogSkill> get copyWith => __$CatalogSkillCopyWithImpl<_CatalogSkill>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _CatalogSkill&&(identical(other.id, id) || other.id == id)&&(identical(other.name, name) || other.name == name)&&(identical(other.category, category) || other.category == category));
}


@override
int get hashCode => Object.hash(runtimeType,id,name,category);

@override
String toString() {
  return 'CatalogSkill(id: $id, name: $name, category: $category)';
}


}

/// @nodoc
abstract mixin class _$CatalogSkillCopyWith<$Res> implements $CatalogSkillCopyWith<$Res> {
  factory _$CatalogSkillCopyWith(_CatalogSkill value, $Res Function(_CatalogSkill) _then) = __$CatalogSkillCopyWithImpl;
@override @useResult
$Res call({
 String id, String name, String category
});




}
/// @nodoc
class __$CatalogSkillCopyWithImpl<$Res>
    implements _$CatalogSkillCopyWith<$Res> {
  __$CatalogSkillCopyWithImpl(this._self, this._then);

  final _CatalogSkill _self;
  final $Res Function(_CatalogSkill) _then;

/// Create a copy of CatalogSkill
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? name = null,Object? category = null,}) {
  return _then(_CatalogSkill(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,category: null == category ? _self.category : category // ignore: cast_nullable_to_non_nullable
as String,
  ));
}


}

/// @nodoc
mixin _$Money {

 String get currency; String get amount;
/// Create a copy of Money
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$MoneyCopyWith<Money> get copyWith => _$MoneyCopyWithImpl<Money>(this as Money, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Money&&(identical(other.currency, currency) || other.currency == currency)&&(identical(other.amount, amount) || other.amount == amount));
}


@override
int get hashCode => Object.hash(runtimeType,currency,amount);

@override
String toString() {
  return 'Money(currency: $currency, amount: $amount)';
}


}

/// @nodoc
abstract mixin class $MoneyCopyWith<$Res>  {
  factory $MoneyCopyWith(Money value, $Res Function(Money) _then) = _$MoneyCopyWithImpl;
@useResult
$Res call({
 String currency, String amount
});




}
/// @nodoc
class _$MoneyCopyWithImpl<$Res>
    implements $MoneyCopyWith<$Res> {
  _$MoneyCopyWithImpl(this._self, this._then);

  final Money _self;
  final $Res Function(Money) _then;

/// Create a copy of Money
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? currency = null,Object? amount = null,}) {
  return _then(_self.copyWith(
currency: null == currency ? _self.currency : currency // ignore: cast_nullable_to_non_nullable
as String,amount: null == amount ? _self.amount : amount // ignore: cast_nullable_to_non_nullable
as String,
  ));
}

}


/// Adds pattern-matching-related methods to [Money].
extension MoneyPatterns on Money {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Money value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Money() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Money value)  $default,){
final _that = this;
switch (_that) {
case _Money():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Money value)?  $default,){
final _that = this;
switch (_that) {
case _Money() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String currency,  String amount)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Money() when $default != null:
return $default(_that.currency,_that.amount);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String currency,  String amount)  $default,) {final _that = this;
switch (_that) {
case _Money():
return $default(_that.currency,_that.amount);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String currency,  String amount)?  $default,) {final _that = this;
switch (_that) {
case _Money() when $default != null:
return $default(_that.currency,_that.amount);case _:
  return null;

}
}

}

/// @nodoc


class _Money implements Money {
  const _Money({required this.currency, required this.amount});
  

@override final  String currency;
@override final  String amount;

/// Create a copy of Money
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$MoneyCopyWith<_Money> get copyWith => __$MoneyCopyWithImpl<_Money>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Money&&(identical(other.currency, currency) || other.currency == currency)&&(identical(other.amount, amount) || other.amount == amount));
}


@override
int get hashCode => Object.hash(runtimeType,currency,amount);

@override
String toString() {
  return 'Money(currency: $currency, amount: $amount)';
}


}

/// @nodoc
abstract mixin class _$MoneyCopyWith<$Res> implements $MoneyCopyWith<$Res> {
  factory _$MoneyCopyWith(_Money value, $Res Function(_Money) _then) = __$MoneyCopyWithImpl;
@override @useResult
$Res call({
 String currency, String amount
});




}
/// @nodoc
class __$MoneyCopyWithImpl<$Res>
    implements _$MoneyCopyWith<$Res> {
  __$MoneyCopyWithImpl(this._self, this._then);

  final _Money _self;
  final $Res Function(_Money) _then;

/// Create a copy of Money
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? currency = null,Object? amount = null,}) {
  return _then(_Money(
currency: null == currency ? _self.currency : currency // ignore: cast_nullable_to_non_nullable
as String,amount: null == amount ? _self.amount : amount // ignore: cast_nullable_to_non_nullable
as String,
  ));
}


}

/// @nodoc
mixin _$ProfileActivity {

 String get id; String get kind; String get title; DateTime get at; String? get txHash; int? get chainId;
/// Create a copy of ProfileActivity
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ProfileActivityCopyWith<ProfileActivity> get copyWith => _$ProfileActivityCopyWithImpl<ProfileActivity>(this as ProfileActivity, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ProfileActivity&&(identical(other.id, id) || other.id == id)&&(identical(other.kind, kind) || other.kind == kind)&&(identical(other.title, title) || other.title == title)&&(identical(other.at, at) || other.at == at)&&(identical(other.txHash, txHash) || other.txHash == txHash)&&(identical(other.chainId, chainId) || other.chainId == chainId));
}


@override
int get hashCode => Object.hash(runtimeType,id,kind,title,at,txHash,chainId);

@override
String toString() {
  return 'ProfileActivity(id: $id, kind: $kind, title: $title, at: $at, txHash: $txHash, chainId: $chainId)';
}


}

/// @nodoc
abstract mixin class $ProfileActivityCopyWith<$Res>  {
  factory $ProfileActivityCopyWith(ProfileActivity value, $Res Function(ProfileActivity) _then) = _$ProfileActivityCopyWithImpl;
@useResult
$Res call({
 String id, String kind, String title, DateTime at, String? txHash, int? chainId
});




}
/// @nodoc
class _$ProfileActivityCopyWithImpl<$Res>
    implements $ProfileActivityCopyWith<$Res> {
  _$ProfileActivityCopyWithImpl(this._self, this._then);

  final ProfileActivity _self;
  final $Res Function(ProfileActivity) _then;

/// Create a copy of ProfileActivity
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? kind = null,Object? title = null,Object? at = null,Object? txHash = freezed,Object? chainId = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,kind: null == kind ? _self.kind : kind // ignore: cast_nullable_to_non_nullable
as String,title: null == title ? _self.title : title // ignore: cast_nullable_to_non_nullable
as String,at: null == at ? _self.at : at // ignore: cast_nullable_to_non_nullable
as DateTime,txHash: freezed == txHash ? _self.txHash : txHash // ignore: cast_nullable_to_non_nullable
as String?,chainId: freezed == chainId ? _self.chainId : chainId // ignore: cast_nullable_to_non_nullable
as int?,
  ));
}

}


/// Adds pattern-matching-related methods to [ProfileActivity].
extension ProfileActivityPatterns on ProfileActivity {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ProfileActivity value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ProfileActivity() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ProfileActivity value)  $default,){
final _that = this;
switch (_that) {
case _ProfileActivity():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ProfileActivity value)?  $default,){
final _that = this;
switch (_that) {
case _ProfileActivity() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String kind,  String title,  DateTime at,  String? txHash,  int? chainId)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ProfileActivity() when $default != null:
return $default(_that.id,_that.kind,_that.title,_that.at,_that.txHash,_that.chainId);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String kind,  String title,  DateTime at,  String? txHash,  int? chainId)  $default,) {final _that = this;
switch (_that) {
case _ProfileActivity():
return $default(_that.id,_that.kind,_that.title,_that.at,_that.txHash,_that.chainId);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String kind,  String title,  DateTime at,  String? txHash,  int? chainId)?  $default,) {final _that = this;
switch (_that) {
case _ProfileActivity() when $default != null:
return $default(_that.id,_that.kind,_that.title,_that.at,_that.txHash,_that.chainId);case _:
  return null;

}
}

}

/// @nodoc


class _ProfileActivity implements ProfileActivity {
  const _ProfileActivity({required this.id, required this.kind, required this.title, required this.at, this.txHash, this.chainId});
  

@override final  String id;
@override final  String kind;
@override final  String title;
@override final  DateTime at;
@override final  String? txHash;
@override final  int? chainId;

/// Create a copy of ProfileActivity
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ProfileActivityCopyWith<_ProfileActivity> get copyWith => __$ProfileActivityCopyWithImpl<_ProfileActivity>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _ProfileActivity&&(identical(other.id, id) || other.id == id)&&(identical(other.kind, kind) || other.kind == kind)&&(identical(other.title, title) || other.title == title)&&(identical(other.at, at) || other.at == at)&&(identical(other.txHash, txHash) || other.txHash == txHash)&&(identical(other.chainId, chainId) || other.chainId == chainId));
}


@override
int get hashCode => Object.hash(runtimeType,id,kind,title,at,txHash,chainId);

@override
String toString() {
  return 'ProfileActivity(id: $id, kind: $kind, title: $title, at: $at, txHash: $txHash, chainId: $chainId)';
}


}

/// @nodoc
abstract mixin class _$ProfileActivityCopyWith<$Res> implements $ProfileActivityCopyWith<$Res> {
  factory _$ProfileActivityCopyWith(_ProfileActivity value, $Res Function(_ProfileActivity) _then) = __$ProfileActivityCopyWithImpl;
@override @useResult
$Res call({
 String id, String kind, String title, DateTime at, String? txHash, int? chainId
});




}
/// @nodoc
class __$ProfileActivityCopyWithImpl<$Res>
    implements _$ProfileActivityCopyWith<$Res> {
  __$ProfileActivityCopyWithImpl(this._self, this._then);

  final _ProfileActivity _self;
  final $Res Function(_ProfileActivity) _then;

/// Create a copy of ProfileActivity
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? kind = null,Object? title = null,Object? at = null,Object? txHash = freezed,Object? chainId = freezed,}) {
  return _then(_ProfileActivity(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,kind: null == kind ? _self.kind : kind // ignore: cast_nullable_to_non_nullable
as String,title: null == title ? _self.title : title // ignore: cast_nullable_to_non_nullable
as String,at: null == at ? _self.at : at // ignore: cast_nullable_to_non_nullable
as DateTime,txHash: freezed == txHash ? _self.txHash : txHash // ignore: cast_nullable_to_non_nullable
as String?,chainId: freezed == chainId ? _self.chainId : chainId // ignore: cast_nullable_to_non_nullable
as int?,
  ));
}


}

/// @nodoc
mixin _$ProfileOverview {

 double get ratingAverage; int get reviewCount; int get completedProjects; int get nftsOwned; int get linkedWallets; bool get totpEnabled; int? get reputationScore; List<Money> get earnings; List<ProfileActivity> get activities; String? get nextCursor;
/// Create a copy of ProfileOverview
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ProfileOverviewCopyWith<ProfileOverview> get copyWith => _$ProfileOverviewCopyWithImpl<ProfileOverview>(this as ProfileOverview, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ProfileOverview&&(identical(other.ratingAverage, ratingAverage) || other.ratingAverage == ratingAverage)&&(identical(other.reviewCount, reviewCount) || other.reviewCount == reviewCount)&&(identical(other.completedProjects, completedProjects) || other.completedProjects == completedProjects)&&(identical(other.nftsOwned, nftsOwned) || other.nftsOwned == nftsOwned)&&(identical(other.linkedWallets, linkedWallets) || other.linkedWallets == linkedWallets)&&(identical(other.totpEnabled, totpEnabled) || other.totpEnabled == totpEnabled)&&(identical(other.reputationScore, reputationScore) || other.reputationScore == reputationScore)&&const DeepCollectionEquality().equals(other.earnings, earnings)&&const DeepCollectionEquality().equals(other.activities, activities)&&(identical(other.nextCursor, nextCursor) || other.nextCursor == nextCursor));
}


@override
int get hashCode => Object.hash(runtimeType,ratingAverage,reviewCount,completedProjects,nftsOwned,linkedWallets,totpEnabled,reputationScore,const DeepCollectionEquality().hash(earnings),const DeepCollectionEquality().hash(activities),nextCursor);

@override
String toString() {
  return 'ProfileOverview(ratingAverage: $ratingAverage, reviewCount: $reviewCount, completedProjects: $completedProjects, nftsOwned: $nftsOwned, linkedWallets: $linkedWallets, totpEnabled: $totpEnabled, reputationScore: $reputationScore, earnings: $earnings, activities: $activities, nextCursor: $nextCursor)';
}


}

/// @nodoc
abstract mixin class $ProfileOverviewCopyWith<$Res>  {
  factory $ProfileOverviewCopyWith(ProfileOverview value, $Res Function(ProfileOverview) _then) = _$ProfileOverviewCopyWithImpl;
@useResult
$Res call({
 double ratingAverage, int reviewCount, int completedProjects, int nftsOwned, int linkedWallets, bool totpEnabled, int? reputationScore, List<Money> earnings, List<ProfileActivity> activities, String? nextCursor
});




}
/// @nodoc
class _$ProfileOverviewCopyWithImpl<$Res>
    implements $ProfileOverviewCopyWith<$Res> {
  _$ProfileOverviewCopyWithImpl(this._self, this._then);

  final ProfileOverview _self;
  final $Res Function(ProfileOverview) _then;

/// Create a copy of ProfileOverview
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? ratingAverage = null,Object? reviewCount = null,Object? completedProjects = null,Object? nftsOwned = null,Object? linkedWallets = null,Object? totpEnabled = null,Object? reputationScore = freezed,Object? earnings = null,Object? activities = null,Object? nextCursor = freezed,}) {
  return _then(_self.copyWith(
ratingAverage: null == ratingAverage ? _self.ratingAverage : ratingAverage // ignore: cast_nullable_to_non_nullable
as double,reviewCount: null == reviewCount ? _self.reviewCount : reviewCount // ignore: cast_nullable_to_non_nullable
as int,completedProjects: null == completedProjects ? _self.completedProjects : completedProjects // ignore: cast_nullable_to_non_nullable
as int,nftsOwned: null == nftsOwned ? _self.nftsOwned : nftsOwned // ignore: cast_nullable_to_non_nullable
as int,linkedWallets: null == linkedWallets ? _self.linkedWallets : linkedWallets // ignore: cast_nullable_to_non_nullable
as int,totpEnabled: null == totpEnabled ? _self.totpEnabled : totpEnabled // ignore: cast_nullable_to_non_nullable
as bool,reputationScore: freezed == reputationScore ? _self.reputationScore : reputationScore // ignore: cast_nullable_to_non_nullable
as int?,earnings: null == earnings ? _self.earnings : earnings // ignore: cast_nullable_to_non_nullable
as List<Money>,activities: null == activities ? _self.activities : activities // ignore: cast_nullable_to_non_nullable
as List<ProfileActivity>,nextCursor: freezed == nextCursor ? _self.nextCursor : nextCursor // ignore: cast_nullable_to_non_nullable
as String?,
  ));
}

}


/// Adds pattern-matching-related methods to [ProfileOverview].
extension ProfileOverviewPatterns on ProfileOverview {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ProfileOverview value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ProfileOverview() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ProfileOverview value)  $default,){
final _that = this;
switch (_that) {
case _ProfileOverview():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ProfileOverview value)?  $default,){
final _that = this;
switch (_that) {
case _ProfileOverview() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( double ratingAverage,  int reviewCount,  int completedProjects,  int nftsOwned,  int linkedWallets,  bool totpEnabled,  int? reputationScore,  List<Money> earnings,  List<ProfileActivity> activities,  String? nextCursor)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ProfileOverview() when $default != null:
return $default(_that.ratingAverage,_that.reviewCount,_that.completedProjects,_that.nftsOwned,_that.linkedWallets,_that.totpEnabled,_that.reputationScore,_that.earnings,_that.activities,_that.nextCursor);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( double ratingAverage,  int reviewCount,  int completedProjects,  int nftsOwned,  int linkedWallets,  bool totpEnabled,  int? reputationScore,  List<Money> earnings,  List<ProfileActivity> activities,  String? nextCursor)  $default,) {final _that = this;
switch (_that) {
case _ProfileOverview():
return $default(_that.ratingAverage,_that.reviewCount,_that.completedProjects,_that.nftsOwned,_that.linkedWallets,_that.totpEnabled,_that.reputationScore,_that.earnings,_that.activities,_that.nextCursor);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( double ratingAverage,  int reviewCount,  int completedProjects,  int nftsOwned,  int linkedWallets,  bool totpEnabled,  int? reputationScore,  List<Money> earnings,  List<ProfileActivity> activities,  String? nextCursor)?  $default,) {final _that = this;
switch (_that) {
case _ProfileOverview() when $default != null:
return $default(_that.ratingAverage,_that.reviewCount,_that.completedProjects,_that.nftsOwned,_that.linkedWallets,_that.totpEnabled,_that.reputationScore,_that.earnings,_that.activities,_that.nextCursor);case _:
  return null;

}
}

}

/// @nodoc


class _ProfileOverview implements ProfileOverview {
  const _ProfileOverview({this.ratingAverage = 0, this.reviewCount = 0, this.completedProjects = 0, this.nftsOwned = 0, this.linkedWallets = 0, this.totpEnabled = false, this.reputationScore, final  List<Money> earnings = const <Money>[], final  List<ProfileActivity> activities = const <ProfileActivity>[], this.nextCursor}): _earnings = earnings,_activities = activities;
  

@override@JsonKey() final  double ratingAverage;
@override@JsonKey() final  int reviewCount;
@override@JsonKey() final  int completedProjects;
@override@JsonKey() final  int nftsOwned;
@override@JsonKey() final  int linkedWallets;
@override@JsonKey() final  bool totpEnabled;
@override final  int? reputationScore;
 final  List<Money> _earnings;
@override@JsonKey() List<Money> get earnings {
  if (_earnings is EqualUnmodifiableListView) return _earnings;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_earnings);
}

 final  List<ProfileActivity> _activities;
@override@JsonKey() List<ProfileActivity> get activities {
  if (_activities is EqualUnmodifiableListView) return _activities;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_activities);
}

@override final  String? nextCursor;

/// Create a copy of ProfileOverview
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ProfileOverviewCopyWith<_ProfileOverview> get copyWith => __$ProfileOverviewCopyWithImpl<_ProfileOverview>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _ProfileOverview&&(identical(other.ratingAverage, ratingAverage) || other.ratingAverage == ratingAverage)&&(identical(other.reviewCount, reviewCount) || other.reviewCount == reviewCount)&&(identical(other.completedProjects, completedProjects) || other.completedProjects == completedProjects)&&(identical(other.nftsOwned, nftsOwned) || other.nftsOwned == nftsOwned)&&(identical(other.linkedWallets, linkedWallets) || other.linkedWallets == linkedWallets)&&(identical(other.totpEnabled, totpEnabled) || other.totpEnabled == totpEnabled)&&(identical(other.reputationScore, reputationScore) || other.reputationScore == reputationScore)&&const DeepCollectionEquality().equals(other._earnings, _earnings)&&const DeepCollectionEquality().equals(other._activities, _activities)&&(identical(other.nextCursor, nextCursor) || other.nextCursor == nextCursor));
}


@override
int get hashCode => Object.hash(runtimeType,ratingAverage,reviewCount,completedProjects,nftsOwned,linkedWallets,totpEnabled,reputationScore,const DeepCollectionEquality().hash(_earnings),const DeepCollectionEquality().hash(_activities),nextCursor);

@override
String toString() {
  return 'ProfileOverview(ratingAverage: $ratingAverage, reviewCount: $reviewCount, completedProjects: $completedProjects, nftsOwned: $nftsOwned, linkedWallets: $linkedWallets, totpEnabled: $totpEnabled, reputationScore: $reputationScore, earnings: $earnings, activities: $activities, nextCursor: $nextCursor)';
}


}

/// @nodoc
abstract mixin class _$ProfileOverviewCopyWith<$Res> implements $ProfileOverviewCopyWith<$Res> {
  factory _$ProfileOverviewCopyWith(_ProfileOverview value, $Res Function(_ProfileOverview) _then) = __$ProfileOverviewCopyWithImpl;
@override @useResult
$Res call({
 double ratingAverage, int reviewCount, int completedProjects, int nftsOwned, int linkedWallets, bool totpEnabled, int? reputationScore, List<Money> earnings, List<ProfileActivity> activities, String? nextCursor
});




}
/// @nodoc
class __$ProfileOverviewCopyWithImpl<$Res>
    implements _$ProfileOverviewCopyWith<$Res> {
  __$ProfileOverviewCopyWithImpl(this._self, this._then);

  final _ProfileOverview _self;
  final $Res Function(_ProfileOverview) _then;

/// Create a copy of ProfileOverview
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? ratingAverage = null,Object? reviewCount = null,Object? completedProjects = null,Object? nftsOwned = null,Object? linkedWallets = null,Object? totpEnabled = null,Object? reputationScore = freezed,Object? earnings = null,Object? activities = null,Object? nextCursor = freezed,}) {
  return _then(_ProfileOverview(
ratingAverage: null == ratingAverage ? _self.ratingAverage : ratingAverage // ignore: cast_nullable_to_non_nullable
as double,reviewCount: null == reviewCount ? _self.reviewCount : reviewCount // ignore: cast_nullable_to_non_nullable
as int,completedProjects: null == completedProjects ? _self.completedProjects : completedProjects // ignore: cast_nullable_to_non_nullable
as int,nftsOwned: null == nftsOwned ? _self.nftsOwned : nftsOwned // ignore: cast_nullable_to_non_nullable
as int,linkedWallets: null == linkedWallets ? _self.linkedWallets : linkedWallets // ignore: cast_nullable_to_non_nullable
as int,totpEnabled: null == totpEnabled ? _self.totpEnabled : totpEnabled // ignore: cast_nullable_to_non_nullable
as bool,reputationScore: freezed == reputationScore ? _self.reputationScore : reputationScore // ignore: cast_nullable_to_non_nullable
as int?,earnings: null == earnings ? _self._earnings : earnings // ignore: cast_nullable_to_non_nullable
as List<Money>,activities: null == activities ? _self._activities : activities // ignore: cast_nullable_to_non_nullable
as List<ProfileActivity>,nextCursor: freezed == nextCursor ? _self.nextCursor : nextCursor // ignore: cast_nullable_to_non_nullable
as String?,
  ));
}


}

/// @nodoc
mixin _$PortfolioItem {

 String get id; PortfolioKind get kind; String get title;/// An `https` URL, or a bundled sample image name in the demo.
 String? get thumbnailUrl; String? get assetId; String? get tokenId; String? get txHash; int? get chainId; DateTime? get occurredAt;
/// Create a copy of PortfolioItem
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$PortfolioItemCopyWith<PortfolioItem> get copyWith => _$PortfolioItemCopyWithImpl<PortfolioItem>(this as PortfolioItem, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is PortfolioItem&&(identical(other.id, id) || other.id == id)&&(identical(other.kind, kind) || other.kind == kind)&&(identical(other.title, title) || other.title == title)&&(identical(other.thumbnailUrl, thumbnailUrl) || other.thumbnailUrl == thumbnailUrl)&&(identical(other.assetId, assetId) || other.assetId == assetId)&&(identical(other.tokenId, tokenId) || other.tokenId == tokenId)&&(identical(other.txHash, txHash) || other.txHash == txHash)&&(identical(other.chainId, chainId) || other.chainId == chainId)&&(identical(other.occurredAt, occurredAt) || other.occurredAt == occurredAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,kind,title,thumbnailUrl,assetId,tokenId,txHash,chainId,occurredAt);

@override
String toString() {
  return 'PortfolioItem(id: $id, kind: $kind, title: $title, thumbnailUrl: $thumbnailUrl, assetId: $assetId, tokenId: $tokenId, txHash: $txHash, chainId: $chainId, occurredAt: $occurredAt)';
}


}

/// @nodoc
abstract mixin class $PortfolioItemCopyWith<$Res>  {
  factory $PortfolioItemCopyWith(PortfolioItem value, $Res Function(PortfolioItem) _then) = _$PortfolioItemCopyWithImpl;
@useResult
$Res call({
 String id, PortfolioKind kind, String title, String? thumbnailUrl, String? assetId, String? tokenId, String? txHash, int? chainId, DateTime? occurredAt
});




}
/// @nodoc
class _$PortfolioItemCopyWithImpl<$Res>
    implements $PortfolioItemCopyWith<$Res> {
  _$PortfolioItemCopyWithImpl(this._self, this._then);

  final PortfolioItem _self;
  final $Res Function(PortfolioItem) _then;

/// Create a copy of PortfolioItem
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? kind = null,Object? title = null,Object? thumbnailUrl = freezed,Object? assetId = freezed,Object? tokenId = freezed,Object? txHash = freezed,Object? chainId = freezed,Object? occurredAt = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,kind: null == kind ? _self.kind : kind // ignore: cast_nullable_to_non_nullable
as PortfolioKind,title: null == title ? _self.title : title // ignore: cast_nullable_to_non_nullable
as String,thumbnailUrl: freezed == thumbnailUrl ? _self.thumbnailUrl : thumbnailUrl // ignore: cast_nullable_to_non_nullable
as String?,assetId: freezed == assetId ? _self.assetId : assetId // ignore: cast_nullable_to_non_nullable
as String?,tokenId: freezed == tokenId ? _self.tokenId : tokenId // ignore: cast_nullable_to_non_nullable
as String?,txHash: freezed == txHash ? _self.txHash : txHash // ignore: cast_nullable_to_non_nullable
as String?,chainId: freezed == chainId ? _self.chainId : chainId // ignore: cast_nullable_to_non_nullable
as int?,occurredAt: freezed == occurredAt ? _self.occurredAt : occurredAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [PortfolioItem].
extension PortfolioItemPatterns on PortfolioItem {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _PortfolioItem value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _PortfolioItem() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _PortfolioItem value)  $default,){
final _that = this;
switch (_that) {
case _PortfolioItem():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _PortfolioItem value)?  $default,){
final _that = this;
switch (_that) {
case _PortfolioItem() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  PortfolioKind kind,  String title,  String? thumbnailUrl,  String? assetId,  String? tokenId,  String? txHash,  int? chainId,  DateTime? occurredAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _PortfolioItem() when $default != null:
return $default(_that.id,_that.kind,_that.title,_that.thumbnailUrl,_that.assetId,_that.tokenId,_that.txHash,_that.chainId,_that.occurredAt);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  PortfolioKind kind,  String title,  String? thumbnailUrl,  String? assetId,  String? tokenId,  String? txHash,  int? chainId,  DateTime? occurredAt)  $default,) {final _that = this;
switch (_that) {
case _PortfolioItem():
return $default(_that.id,_that.kind,_that.title,_that.thumbnailUrl,_that.assetId,_that.tokenId,_that.txHash,_that.chainId,_that.occurredAt);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  PortfolioKind kind,  String title,  String? thumbnailUrl,  String? assetId,  String? tokenId,  String? txHash,  int? chainId,  DateTime? occurredAt)?  $default,) {final _that = this;
switch (_that) {
case _PortfolioItem() when $default != null:
return $default(_that.id,_that.kind,_that.title,_that.thumbnailUrl,_that.assetId,_that.tokenId,_that.txHash,_that.chainId,_that.occurredAt);case _:
  return null;

}
}

}

/// @nodoc


class _PortfolioItem implements PortfolioItem {
  const _PortfolioItem({required this.id, required this.kind, this.title = '', this.thumbnailUrl, this.assetId, this.tokenId, this.txHash, this.chainId, this.occurredAt});
  

@override final  String id;
@override final  PortfolioKind kind;
@override@JsonKey() final  String title;
/// An `https` URL, or a bundled sample image name in the demo.
@override final  String? thumbnailUrl;
@override final  String? assetId;
@override final  String? tokenId;
@override final  String? txHash;
@override final  int? chainId;
@override final  DateTime? occurredAt;

/// Create a copy of PortfolioItem
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$PortfolioItemCopyWith<_PortfolioItem> get copyWith => __$PortfolioItemCopyWithImpl<_PortfolioItem>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _PortfolioItem&&(identical(other.id, id) || other.id == id)&&(identical(other.kind, kind) || other.kind == kind)&&(identical(other.title, title) || other.title == title)&&(identical(other.thumbnailUrl, thumbnailUrl) || other.thumbnailUrl == thumbnailUrl)&&(identical(other.assetId, assetId) || other.assetId == assetId)&&(identical(other.tokenId, tokenId) || other.tokenId == tokenId)&&(identical(other.txHash, txHash) || other.txHash == txHash)&&(identical(other.chainId, chainId) || other.chainId == chainId)&&(identical(other.occurredAt, occurredAt) || other.occurredAt == occurredAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,kind,title,thumbnailUrl,assetId,tokenId,txHash,chainId,occurredAt);

@override
String toString() {
  return 'PortfolioItem(id: $id, kind: $kind, title: $title, thumbnailUrl: $thumbnailUrl, assetId: $assetId, tokenId: $tokenId, txHash: $txHash, chainId: $chainId, occurredAt: $occurredAt)';
}


}

/// @nodoc
abstract mixin class _$PortfolioItemCopyWith<$Res> implements $PortfolioItemCopyWith<$Res> {
  factory _$PortfolioItemCopyWith(_PortfolioItem value, $Res Function(_PortfolioItem) _then) = __$PortfolioItemCopyWithImpl;
@override @useResult
$Res call({
 String id, PortfolioKind kind, String title, String? thumbnailUrl, String? assetId, String? tokenId, String? txHash, int? chainId, DateTime? occurredAt
});




}
/// @nodoc
class __$PortfolioItemCopyWithImpl<$Res>
    implements _$PortfolioItemCopyWith<$Res> {
  __$PortfolioItemCopyWithImpl(this._self, this._then);

  final _PortfolioItem _self;
  final $Res Function(_PortfolioItem) _then;

/// Create a copy of PortfolioItem
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? kind = null,Object? title = null,Object? thumbnailUrl = freezed,Object? assetId = freezed,Object? tokenId = freezed,Object? txHash = freezed,Object? chainId = freezed,Object? occurredAt = freezed,}) {
  return _then(_PortfolioItem(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,kind: null == kind ? _self.kind : kind // ignore: cast_nullable_to_non_nullable
as PortfolioKind,title: null == title ? _self.title : title // ignore: cast_nullable_to_non_nullable
as String,thumbnailUrl: freezed == thumbnailUrl ? _self.thumbnailUrl : thumbnailUrl // ignore: cast_nullable_to_non_nullable
as String?,assetId: freezed == assetId ? _self.assetId : assetId // ignore: cast_nullable_to_non_nullable
as String?,tokenId: freezed == tokenId ? _self.tokenId : tokenId // ignore: cast_nullable_to_non_nullable
as String?,txHash: freezed == txHash ? _self.txHash : txHash // ignore: cast_nullable_to_non_nullable
as String?,chainId: freezed == chainId ? _self.chainId : chainId // ignore: cast_nullable_to_non_nullable
as int?,occurredAt: freezed == occurredAt ? _self.occurredAt : occurredAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

/// @nodoc
mixin _$PortfolioPage {

 List<PortfolioItem> get items; Map<PortfolioKind, int> get counts;
/// Create a copy of PortfolioPage
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$PortfolioPageCopyWith<PortfolioPage> get copyWith => _$PortfolioPageCopyWithImpl<PortfolioPage>(this as PortfolioPage, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is PortfolioPage&&const DeepCollectionEquality().equals(other.items, items)&&const DeepCollectionEquality().equals(other.counts, counts));
}


@override
int get hashCode => Object.hash(runtimeType,const DeepCollectionEquality().hash(items),const DeepCollectionEquality().hash(counts));

@override
String toString() {
  return 'PortfolioPage(items: $items, counts: $counts)';
}


}

/// @nodoc
abstract mixin class $PortfolioPageCopyWith<$Res>  {
  factory $PortfolioPageCopyWith(PortfolioPage value, $Res Function(PortfolioPage) _then) = _$PortfolioPageCopyWithImpl;
@useResult
$Res call({
 List<PortfolioItem> items, Map<PortfolioKind, int> counts
});




}
/// @nodoc
class _$PortfolioPageCopyWithImpl<$Res>
    implements $PortfolioPageCopyWith<$Res> {
  _$PortfolioPageCopyWithImpl(this._self, this._then);

  final PortfolioPage _self;
  final $Res Function(PortfolioPage) _then;

/// Create a copy of PortfolioPage
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? items = null,Object? counts = null,}) {
  return _then(_self.copyWith(
items: null == items ? _self.items : items // ignore: cast_nullable_to_non_nullable
as List<PortfolioItem>,counts: null == counts ? _self.counts : counts // ignore: cast_nullable_to_non_nullable
as Map<PortfolioKind, int>,
  ));
}

}


/// Adds pattern-matching-related methods to [PortfolioPage].
extension PortfolioPagePatterns on PortfolioPage {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _PortfolioPage value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _PortfolioPage() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _PortfolioPage value)  $default,){
final _that = this;
switch (_that) {
case _PortfolioPage():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _PortfolioPage value)?  $default,){
final _that = this;
switch (_that) {
case _PortfolioPage() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( List<PortfolioItem> items,  Map<PortfolioKind, int> counts)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _PortfolioPage() when $default != null:
return $default(_that.items,_that.counts);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( List<PortfolioItem> items,  Map<PortfolioKind, int> counts)  $default,) {final _that = this;
switch (_that) {
case _PortfolioPage():
return $default(_that.items,_that.counts);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( List<PortfolioItem> items,  Map<PortfolioKind, int> counts)?  $default,) {final _that = this;
switch (_that) {
case _PortfolioPage() when $default != null:
return $default(_that.items,_that.counts);case _:
  return null;

}
}

}

/// @nodoc


class _PortfolioPage implements PortfolioPage {
  const _PortfolioPage({final  List<PortfolioItem> items = const <PortfolioItem>[], final  Map<PortfolioKind, int> counts = const <PortfolioKind, int>{}}): _items = items,_counts = counts;
  

 final  List<PortfolioItem> _items;
@override@JsonKey() List<PortfolioItem> get items {
  if (_items is EqualUnmodifiableListView) return _items;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_items);
}

 final  Map<PortfolioKind, int> _counts;
@override@JsonKey() Map<PortfolioKind, int> get counts {
  if (_counts is EqualUnmodifiableMapView) return _counts;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableMapView(_counts);
}


/// Create a copy of PortfolioPage
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$PortfolioPageCopyWith<_PortfolioPage> get copyWith => __$PortfolioPageCopyWithImpl<_PortfolioPage>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _PortfolioPage&&const DeepCollectionEquality().equals(other._items, _items)&&const DeepCollectionEquality().equals(other._counts, _counts));
}


@override
int get hashCode => Object.hash(runtimeType,const DeepCollectionEquality().hash(_items),const DeepCollectionEquality().hash(_counts));

@override
String toString() {
  return 'PortfolioPage(items: $items, counts: $counts)';
}


}

/// @nodoc
abstract mixin class _$PortfolioPageCopyWith<$Res> implements $PortfolioPageCopyWith<$Res> {
  factory _$PortfolioPageCopyWith(_PortfolioPage value, $Res Function(_PortfolioPage) _then) = __$PortfolioPageCopyWithImpl;
@override @useResult
$Res call({
 List<PortfolioItem> items, Map<PortfolioKind, int> counts
});




}
/// @nodoc
class __$PortfolioPageCopyWithImpl<$Res>
    implements _$PortfolioPageCopyWith<$Res> {
  __$PortfolioPageCopyWithImpl(this._self, this._then);

  final _PortfolioPage _self;
  final $Res Function(_PortfolioPage) _then;

/// Create a copy of PortfolioPage
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? items = null,Object? counts = null,}) {
  return _then(_PortfolioPage(
items: null == items ? _self._items : items // ignore: cast_nullable_to_non_nullable
as List<PortfolioItem>,counts: null == counts ? _self._counts : counts // ignore: cast_nullable_to_non_nullable
as Map<PortfolioKind, int>,
  ));
}


}

/// @nodoc
mixin _$ProfileReview {

 String get id; int get rating; DateTime get createdAt; String? get comment;/// `buyer` or `seller`: the side the reviewer took in the order.
 String? get roleOfReviewer; String? get reviewerUsername; String? get reviewerDisplayName;
/// Create a copy of ProfileReview
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ProfileReviewCopyWith<ProfileReview> get copyWith => _$ProfileReviewCopyWithImpl<ProfileReview>(this as ProfileReview, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ProfileReview&&(identical(other.id, id) || other.id == id)&&(identical(other.rating, rating) || other.rating == rating)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.comment, comment) || other.comment == comment)&&(identical(other.roleOfReviewer, roleOfReviewer) || other.roleOfReviewer == roleOfReviewer)&&(identical(other.reviewerUsername, reviewerUsername) || other.reviewerUsername == reviewerUsername)&&(identical(other.reviewerDisplayName, reviewerDisplayName) || other.reviewerDisplayName == reviewerDisplayName));
}


@override
int get hashCode => Object.hash(runtimeType,id,rating,createdAt,comment,roleOfReviewer,reviewerUsername,reviewerDisplayName);

@override
String toString() {
  return 'ProfileReview(id: $id, rating: $rating, createdAt: $createdAt, comment: $comment, roleOfReviewer: $roleOfReviewer, reviewerUsername: $reviewerUsername, reviewerDisplayName: $reviewerDisplayName)';
}


}

/// @nodoc
abstract mixin class $ProfileReviewCopyWith<$Res>  {
  factory $ProfileReviewCopyWith(ProfileReview value, $Res Function(ProfileReview) _then) = _$ProfileReviewCopyWithImpl;
@useResult
$Res call({
 String id, int rating, DateTime createdAt, String? comment, String? roleOfReviewer, String? reviewerUsername, String? reviewerDisplayName
});




}
/// @nodoc
class _$ProfileReviewCopyWithImpl<$Res>
    implements $ProfileReviewCopyWith<$Res> {
  _$ProfileReviewCopyWithImpl(this._self, this._then);

  final ProfileReview _self;
  final $Res Function(ProfileReview) _then;

/// Create a copy of ProfileReview
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? rating = null,Object? createdAt = null,Object? comment = freezed,Object? roleOfReviewer = freezed,Object? reviewerUsername = freezed,Object? reviewerDisplayName = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,rating: null == rating ? _self.rating : rating // ignore: cast_nullable_to_non_nullable
as int,createdAt: null == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime,comment: freezed == comment ? _self.comment : comment // ignore: cast_nullable_to_non_nullable
as String?,roleOfReviewer: freezed == roleOfReviewer ? _self.roleOfReviewer : roleOfReviewer // ignore: cast_nullable_to_non_nullable
as String?,reviewerUsername: freezed == reviewerUsername ? _self.reviewerUsername : reviewerUsername // ignore: cast_nullable_to_non_nullable
as String?,reviewerDisplayName: freezed == reviewerDisplayName ? _self.reviewerDisplayName : reviewerDisplayName // ignore: cast_nullable_to_non_nullable
as String?,
  ));
}

}


/// Adds pattern-matching-related methods to [ProfileReview].
extension ProfileReviewPatterns on ProfileReview {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ProfileReview value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ProfileReview() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ProfileReview value)  $default,){
final _that = this;
switch (_that) {
case _ProfileReview():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ProfileReview value)?  $default,){
final _that = this;
switch (_that) {
case _ProfileReview() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  int rating,  DateTime createdAt,  String? comment,  String? roleOfReviewer,  String? reviewerUsername,  String? reviewerDisplayName)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ProfileReview() when $default != null:
return $default(_that.id,_that.rating,_that.createdAt,_that.comment,_that.roleOfReviewer,_that.reviewerUsername,_that.reviewerDisplayName);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  int rating,  DateTime createdAt,  String? comment,  String? roleOfReviewer,  String? reviewerUsername,  String? reviewerDisplayName)  $default,) {final _that = this;
switch (_that) {
case _ProfileReview():
return $default(_that.id,_that.rating,_that.createdAt,_that.comment,_that.roleOfReviewer,_that.reviewerUsername,_that.reviewerDisplayName);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  int rating,  DateTime createdAt,  String? comment,  String? roleOfReviewer,  String? reviewerUsername,  String? reviewerDisplayName)?  $default,) {final _that = this;
switch (_that) {
case _ProfileReview() when $default != null:
return $default(_that.id,_that.rating,_that.createdAt,_that.comment,_that.roleOfReviewer,_that.reviewerUsername,_that.reviewerDisplayName);case _:
  return null;

}
}

}

/// @nodoc


class _ProfileReview extends ProfileReview {
  const _ProfileReview({required this.id, required this.rating, required this.createdAt, this.comment, this.roleOfReviewer, this.reviewerUsername, this.reviewerDisplayName}): super._();
  

@override final  String id;
@override final  int rating;
@override final  DateTime createdAt;
@override final  String? comment;
/// `buyer` or `seller`: the side the reviewer took in the order.
@override final  String? roleOfReviewer;
@override final  String? reviewerUsername;
@override final  String? reviewerDisplayName;

/// Create a copy of ProfileReview
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ProfileReviewCopyWith<_ProfileReview> get copyWith => __$ProfileReviewCopyWithImpl<_ProfileReview>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _ProfileReview&&(identical(other.id, id) || other.id == id)&&(identical(other.rating, rating) || other.rating == rating)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.comment, comment) || other.comment == comment)&&(identical(other.roleOfReviewer, roleOfReviewer) || other.roleOfReviewer == roleOfReviewer)&&(identical(other.reviewerUsername, reviewerUsername) || other.reviewerUsername == reviewerUsername)&&(identical(other.reviewerDisplayName, reviewerDisplayName) || other.reviewerDisplayName == reviewerDisplayName));
}


@override
int get hashCode => Object.hash(runtimeType,id,rating,createdAt,comment,roleOfReviewer,reviewerUsername,reviewerDisplayName);

@override
String toString() {
  return 'ProfileReview(id: $id, rating: $rating, createdAt: $createdAt, comment: $comment, roleOfReviewer: $roleOfReviewer, reviewerUsername: $reviewerUsername, reviewerDisplayName: $reviewerDisplayName)';
}


}

/// @nodoc
abstract mixin class _$ProfileReviewCopyWith<$Res> implements $ProfileReviewCopyWith<$Res> {
  factory _$ProfileReviewCopyWith(_ProfileReview value, $Res Function(_ProfileReview) _then) = __$ProfileReviewCopyWithImpl;
@override @useResult
$Res call({
 String id, int rating, DateTime createdAt, String? comment, String? roleOfReviewer, String? reviewerUsername, String? reviewerDisplayName
});




}
/// @nodoc
class __$ProfileReviewCopyWithImpl<$Res>
    implements _$ProfileReviewCopyWith<$Res> {
  __$ProfileReviewCopyWithImpl(this._self, this._then);

  final _ProfileReview _self;
  final $Res Function(_ProfileReview) _then;

/// Create a copy of ProfileReview
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? rating = null,Object? createdAt = null,Object? comment = freezed,Object? roleOfReviewer = freezed,Object? reviewerUsername = freezed,Object? reviewerDisplayName = freezed,}) {
  return _then(_ProfileReview(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,rating: null == rating ? _self.rating : rating // ignore: cast_nullable_to_non_nullable
as int,createdAt: null == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime,comment: freezed == comment ? _self.comment : comment // ignore: cast_nullable_to_non_nullable
as String?,roleOfReviewer: freezed == roleOfReviewer ? _self.roleOfReviewer : roleOfReviewer // ignore: cast_nullable_to_non_nullable
as String?,reviewerUsername: freezed == reviewerUsername ? _self.reviewerUsername : reviewerUsername // ignore: cast_nullable_to_non_nullable
as String?,reviewerDisplayName: freezed == reviewerDisplayName ? _self.reviewerDisplayName : reviewerDisplayName // ignore: cast_nullable_to_non_nullable
as String?,
  ));
}


}

/// @nodoc
mixin _$ReviewEligibility {

 String get escrowId; String get buyerId; String get sellerId; DateTime get completedAt; DateTime get reviewDeadline; bool get buyerReviewed; bool get sellerReviewed; Money? get amount;
/// Create a copy of ReviewEligibility
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ReviewEligibilityCopyWith<ReviewEligibility> get copyWith => _$ReviewEligibilityCopyWithImpl<ReviewEligibility>(this as ReviewEligibility, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is ReviewEligibility&&(identical(other.escrowId, escrowId) || other.escrowId == escrowId)&&(identical(other.buyerId, buyerId) || other.buyerId == buyerId)&&(identical(other.sellerId, sellerId) || other.sellerId == sellerId)&&(identical(other.completedAt, completedAt) || other.completedAt == completedAt)&&(identical(other.reviewDeadline, reviewDeadline) || other.reviewDeadline == reviewDeadline)&&(identical(other.buyerReviewed, buyerReviewed) || other.buyerReviewed == buyerReviewed)&&(identical(other.sellerReviewed, sellerReviewed) || other.sellerReviewed == sellerReviewed)&&(identical(other.amount, amount) || other.amount == amount));
}


@override
int get hashCode => Object.hash(runtimeType,escrowId,buyerId,sellerId,completedAt,reviewDeadline,buyerReviewed,sellerReviewed,amount);

@override
String toString() {
  return 'ReviewEligibility(escrowId: $escrowId, buyerId: $buyerId, sellerId: $sellerId, completedAt: $completedAt, reviewDeadline: $reviewDeadline, buyerReviewed: $buyerReviewed, sellerReviewed: $sellerReviewed, amount: $amount)';
}


}

/// @nodoc
abstract mixin class $ReviewEligibilityCopyWith<$Res>  {
  factory $ReviewEligibilityCopyWith(ReviewEligibility value, $Res Function(ReviewEligibility) _then) = _$ReviewEligibilityCopyWithImpl;
@useResult
$Res call({
 String escrowId, String buyerId, String sellerId, DateTime completedAt, DateTime reviewDeadline, bool buyerReviewed, bool sellerReviewed, Money? amount
});


$MoneyCopyWith<$Res>? get amount;

}
/// @nodoc
class _$ReviewEligibilityCopyWithImpl<$Res>
    implements $ReviewEligibilityCopyWith<$Res> {
  _$ReviewEligibilityCopyWithImpl(this._self, this._then);

  final ReviewEligibility _self;
  final $Res Function(ReviewEligibility) _then;

/// Create a copy of ReviewEligibility
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? escrowId = null,Object? buyerId = null,Object? sellerId = null,Object? completedAt = null,Object? reviewDeadline = null,Object? buyerReviewed = null,Object? sellerReviewed = null,Object? amount = freezed,}) {
  return _then(_self.copyWith(
escrowId: null == escrowId ? _self.escrowId : escrowId // ignore: cast_nullable_to_non_nullable
as String,buyerId: null == buyerId ? _self.buyerId : buyerId // ignore: cast_nullable_to_non_nullable
as String,sellerId: null == sellerId ? _self.sellerId : sellerId // ignore: cast_nullable_to_non_nullable
as String,completedAt: null == completedAt ? _self.completedAt : completedAt // ignore: cast_nullable_to_non_nullable
as DateTime,reviewDeadline: null == reviewDeadline ? _self.reviewDeadline : reviewDeadline // ignore: cast_nullable_to_non_nullable
as DateTime,buyerReviewed: null == buyerReviewed ? _self.buyerReviewed : buyerReviewed // ignore: cast_nullable_to_non_nullable
as bool,sellerReviewed: null == sellerReviewed ? _self.sellerReviewed : sellerReviewed // ignore: cast_nullable_to_non_nullable
as bool,amount: freezed == amount ? _self.amount : amount // ignore: cast_nullable_to_non_nullable
as Money?,
  ));
}
/// Create a copy of ReviewEligibility
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$MoneyCopyWith<$Res>? get amount {
    if (_self.amount == null) {
    return null;
  }

  return $MoneyCopyWith<$Res>(_self.amount!, (value) {
    return _then(_self.copyWith(amount: value));
  });
}
}


/// Adds pattern-matching-related methods to [ReviewEligibility].
extension ReviewEligibilityPatterns on ReviewEligibility {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _ReviewEligibility value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _ReviewEligibility() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _ReviewEligibility value)  $default,){
final _that = this;
switch (_that) {
case _ReviewEligibility():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _ReviewEligibility value)?  $default,){
final _that = this;
switch (_that) {
case _ReviewEligibility() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String escrowId,  String buyerId,  String sellerId,  DateTime completedAt,  DateTime reviewDeadline,  bool buyerReviewed,  bool sellerReviewed,  Money? amount)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _ReviewEligibility() when $default != null:
return $default(_that.escrowId,_that.buyerId,_that.sellerId,_that.completedAt,_that.reviewDeadline,_that.buyerReviewed,_that.sellerReviewed,_that.amount);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String escrowId,  String buyerId,  String sellerId,  DateTime completedAt,  DateTime reviewDeadline,  bool buyerReviewed,  bool sellerReviewed,  Money? amount)  $default,) {final _that = this;
switch (_that) {
case _ReviewEligibility():
return $default(_that.escrowId,_that.buyerId,_that.sellerId,_that.completedAt,_that.reviewDeadline,_that.buyerReviewed,_that.sellerReviewed,_that.amount);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String escrowId,  String buyerId,  String sellerId,  DateTime completedAt,  DateTime reviewDeadline,  bool buyerReviewed,  bool sellerReviewed,  Money? amount)?  $default,) {final _that = this;
switch (_that) {
case _ReviewEligibility() when $default != null:
return $default(_that.escrowId,_that.buyerId,_that.sellerId,_that.completedAt,_that.reviewDeadline,_that.buyerReviewed,_that.sellerReviewed,_that.amount);case _:
  return null;

}
}

}

/// @nodoc


class _ReviewEligibility extends ReviewEligibility {
  const _ReviewEligibility({required this.escrowId, required this.buyerId, required this.sellerId, required this.completedAt, required this.reviewDeadline, this.buyerReviewed = false, this.sellerReviewed = false, this.amount}): super._();
  

@override final  String escrowId;
@override final  String buyerId;
@override final  String sellerId;
@override final  DateTime completedAt;
@override final  DateTime reviewDeadline;
@override@JsonKey() final  bool buyerReviewed;
@override@JsonKey() final  bool sellerReviewed;
@override final  Money? amount;

/// Create a copy of ReviewEligibility
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ReviewEligibilityCopyWith<_ReviewEligibility> get copyWith => __$ReviewEligibilityCopyWithImpl<_ReviewEligibility>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _ReviewEligibility&&(identical(other.escrowId, escrowId) || other.escrowId == escrowId)&&(identical(other.buyerId, buyerId) || other.buyerId == buyerId)&&(identical(other.sellerId, sellerId) || other.sellerId == sellerId)&&(identical(other.completedAt, completedAt) || other.completedAt == completedAt)&&(identical(other.reviewDeadline, reviewDeadline) || other.reviewDeadline == reviewDeadline)&&(identical(other.buyerReviewed, buyerReviewed) || other.buyerReviewed == buyerReviewed)&&(identical(other.sellerReviewed, sellerReviewed) || other.sellerReviewed == sellerReviewed)&&(identical(other.amount, amount) || other.amount == amount));
}


@override
int get hashCode => Object.hash(runtimeType,escrowId,buyerId,sellerId,completedAt,reviewDeadline,buyerReviewed,sellerReviewed,amount);

@override
String toString() {
  return 'ReviewEligibility(escrowId: $escrowId, buyerId: $buyerId, sellerId: $sellerId, completedAt: $completedAt, reviewDeadline: $reviewDeadline, buyerReviewed: $buyerReviewed, sellerReviewed: $sellerReviewed, amount: $amount)';
}


}

/// @nodoc
abstract mixin class _$ReviewEligibilityCopyWith<$Res> implements $ReviewEligibilityCopyWith<$Res> {
  factory _$ReviewEligibilityCopyWith(_ReviewEligibility value, $Res Function(_ReviewEligibility) _then) = __$ReviewEligibilityCopyWithImpl;
@override @useResult
$Res call({
 String escrowId, String buyerId, String sellerId, DateTime completedAt, DateTime reviewDeadline, bool buyerReviewed, bool sellerReviewed, Money? amount
});


@override $MoneyCopyWith<$Res>? get amount;

}
/// @nodoc
class __$ReviewEligibilityCopyWithImpl<$Res>
    implements _$ReviewEligibilityCopyWith<$Res> {
  __$ReviewEligibilityCopyWithImpl(this._self, this._then);

  final _ReviewEligibility _self;
  final $Res Function(_ReviewEligibility) _then;

/// Create a copy of ReviewEligibility
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? escrowId = null,Object? buyerId = null,Object? sellerId = null,Object? completedAt = null,Object? reviewDeadline = null,Object? buyerReviewed = null,Object? sellerReviewed = null,Object? amount = freezed,}) {
  return _then(_ReviewEligibility(
escrowId: null == escrowId ? _self.escrowId : escrowId // ignore: cast_nullable_to_non_nullable
as String,buyerId: null == buyerId ? _self.buyerId : buyerId // ignore: cast_nullable_to_non_nullable
as String,sellerId: null == sellerId ? _self.sellerId : sellerId // ignore: cast_nullable_to_non_nullable
as String,completedAt: null == completedAt ? _self.completedAt : completedAt // ignore: cast_nullable_to_non_nullable
as DateTime,reviewDeadline: null == reviewDeadline ? _self.reviewDeadline : reviewDeadline // ignore: cast_nullable_to_non_nullable
as DateTime,buyerReviewed: null == buyerReviewed ? _self.buyerReviewed : buyerReviewed // ignore: cast_nullable_to_non_nullable
as bool,sellerReviewed: null == sellerReviewed ? _self.sellerReviewed : sellerReviewed // ignore: cast_nullable_to_non_nullable
as bool,amount: freezed == amount ? _self.amount : amount // ignore: cast_nullable_to_non_nullable
as Money?,
  ));
}

/// Create a copy of ReviewEligibility
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$MoneyCopyWith<$Res>? get amount {
    if (_self.amount == null) {
    return null;
  }

  return $MoneyCopyWith<$Res>(_self.amount!, (value) {
    return _then(_self.copyWith(amount: value));
  });
}
}

// dart format on

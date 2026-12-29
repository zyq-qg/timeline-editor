"use strict";
var TimelineApp = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/app.ts
  var app_exports = {};
  __export(app_exports, {
    bootstrapApp: () => bootstrapApp
  });

  // node_modules/immer/dist/immer.mjs
  var NOTHING = Symbol.for("immer-nothing");
  var DRAFTABLE = Symbol.for("immer-draftable");
  var DRAFT_STATE = Symbol.for("immer-state");
  var errors = true ? [
    // All error codes, starting by 0:
    function(plugin) {
      return `The plugin for '${plugin}' has not been loaded into Immer. To enable the plugin, import and call \`enable${plugin}()\` when initializing your application.`;
    },
    function(thing) {
      return `produce can only be called on things that are draftable: plain objects, arrays, Map, Set or classes that are marked with '[immerable]: true'. Got '${thing}'`;
    },
    "This object has been frozen and should not be mutated",
    function(data) {
      return "Cannot use a proxy that has been revoked. Did you pass an object from inside an immer function to an async process? " + data;
    },
    "An immer producer returned a new value *and* modified its draft. Either return a new value *or* modify the draft.",
    "Immer forbids circular references",
    "The first or second argument to `produce` must be a function",
    "The third argument to `produce` must be a function or undefined",
    "First argument to `createDraft` must be a plain object, an array, or an immerable object",
    "First argument to `finishDraft` must be a draft returned by `createDraft`",
    function(thing) {
      return `'current' expects a draft, got: ${thing}`;
    },
    "Object.defineProperty() cannot be used on an Immer draft",
    "Object.setPrototypeOf() cannot be used on an Immer draft",
    "Immer only supports deleting array indices",
    "Immer only supports setting array indices and the 'length' property",
    function(thing) {
      return `'original' expects a draft, got: ${thing}`;
    }
    // Note: if more errors are added, the errorOffset in Patches.ts should be increased
    // See Patches.ts for additional errors
  ] : [];
  function die(error, ...args) {
    if (true) {
      const e = errors[error];
      const msg = typeof e === "function" ? e.apply(null, args) : e;
      throw new Error(`[Immer] ${msg}`);
    }
    throw new Error(
      `[Immer] minified error nr: ${error}. Full error at: https://bit.ly/3cXEKWf`
    );
  }
  var getPrototypeOf = Object.getPrototypeOf;
  function isDraft(value) {
    return !!value && !!value[DRAFT_STATE];
  }
  function isDraftable(value) {
    if (!value)
      return false;
    return isPlainObject(value) || Array.isArray(value) || !!value[DRAFTABLE] || !!value.constructor?.[DRAFTABLE] || isMap(value) || isSet(value);
  }
  var objectCtorString = Object.prototype.constructor.toString();
  var cachedCtorStrings = /* @__PURE__ */ new WeakMap();
  function isPlainObject(value) {
    if (!value || typeof value !== "object")
      return false;
    const proto = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype)
      return true;
    const Ctor = Object.hasOwnProperty.call(proto, "constructor") && proto.constructor;
    if (Ctor === Object)
      return true;
    if (typeof Ctor !== "function")
      return false;
    let ctorString = cachedCtorStrings.get(Ctor);
    if (ctorString === void 0) {
      ctorString = Function.toString.call(Ctor);
      cachedCtorStrings.set(Ctor, ctorString);
    }
    return ctorString === objectCtorString;
  }
  function each(obj, iter, strict = true) {
    if (getArchtype(obj) === 0) {
      const keys = strict ? Reflect.ownKeys(obj) : Object.keys(obj);
      keys.forEach((key) => {
        iter(key, obj[key], obj);
      });
    } else {
      obj.forEach((entry, index) => iter(index, entry, obj));
    }
  }
  function getArchtype(thing) {
    const state = thing[DRAFT_STATE];
    return state ? state.type_ : Array.isArray(thing) ? 1 : isMap(thing) ? 2 : isSet(thing) ? 3 : 0;
  }
  function has(thing, prop) {
    return getArchtype(thing) === 2 ? thing.has(prop) : Object.prototype.hasOwnProperty.call(thing, prop);
  }
  function get(thing, prop) {
    return getArchtype(thing) === 2 ? thing.get(prop) : thing[prop];
  }
  function set(thing, propOrOldValue, value) {
    const t = getArchtype(thing);
    if (t === 2)
      thing.set(propOrOldValue, value);
    else if (t === 3) {
      thing.add(value);
    } else
      thing[propOrOldValue] = value;
  }
  function is(x, y) {
    if (x === y) {
      return x !== 0 || 1 / x === 1 / y;
    } else {
      return x !== x && y !== y;
    }
  }
  function isMap(target) {
    return target instanceof Map;
  }
  function isSet(target) {
    return target instanceof Set;
  }
  function latest(state) {
    return state.copy_ || state.base_;
  }
  function shallowCopy(base, strict) {
    if (isMap(base)) {
      return new Map(base);
    }
    if (isSet(base)) {
      return new Set(base);
    }
    if (Array.isArray(base))
      return Array.prototype.slice.call(base);
    const isPlain = isPlainObject(base);
    if (strict === true || strict === "class_only" && !isPlain) {
      const descriptors = Object.getOwnPropertyDescriptors(base);
      delete descriptors[DRAFT_STATE];
      let keys = Reflect.ownKeys(descriptors);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const desc = descriptors[key];
        if (desc.writable === false) {
          desc.writable = true;
          desc.configurable = true;
        }
        if (desc.get || desc.set)
          descriptors[key] = {
            configurable: true,
            writable: true,
            // could live with !!desc.set as well here...
            enumerable: desc.enumerable,
            value: base[key]
          };
      }
      return Object.create(getPrototypeOf(base), descriptors);
    } else {
      const proto = getPrototypeOf(base);
      if (proto !== null && isPlain) {
        return { ...base };
      }
      const obj = Object.create(proto);
      return Object.assign(obj, base);
    }
  }
  function freeze(obj, deep = false) {
    if (isFrozen(obj) || isDraft(obj) || !isDraftable(obj))
      return obj;
    if (getArchtype(obj) > 1) {
      Object.defineProperties(obj, {
        set: dontMutateMethodOverride,
        add: dontMutateMethodOverride,
        clear: dontMutateMethodOverride,
        delete: dontMutateMethodOverride
      });
    }
    Object.freeze(obj);
    if (deep)
      Object.values(obj).forEach((value) => freeze(value, true));
    return obj;
  }
  function dontMutateFrozenCollections() {
    die(2);
  }
  var dontMutateMethodOverride = {
    value: dontMutateFrozenCollections
  };
  function isFrozen(obj) {
    if (obj === null || typeof obj !== "object")
      return true;
    return Object.isFrozen(obj);
  }
  var plugins = {};
  function getPlugin(pluginKey) {
    const plugin = plugins[pluginKey];
    if (!plugin) {
      die(0, pluginKey);
    }
    return plugin;
  }
  function loadPlugin(pluginKey, implementation) {
    if (!plugins[pluginKey])
      plugins[pluginKey] = implementation;
  }
  var currentScope;
  function getCurrentScope() {
    return currentScope;
  }
  function createScope(parent_, immer_) {
    return {
      drafts_: [],
      parent_,
      immer_,
      // Whenever the modified draft contains a draft from another scope, we
      // need to prevent auto-freezing so the unowned draft can be finalized.
      canAutoFreeze_: true,
      unfinalizedDrafts_: 0
    };
  }
  function usePatchesInScope(scope, patchListener) {
    if (patchListener) {
      getPlugin("Patches");
      scope.patches_ = [];
      scope.inversePatches_ = [];
      scope.patchListener_ = patchListener;
    }
  }
  function revokeScope(scope) {
    leaveScope(scope);
    scope.drafts_.forEach(revokeDraft);
    scope.drafts_ = null;
  }
  function leaveScope(scope) {
    if (scope === currentScope) {
      currentScope = scope.parent_;
    }
  }
  function enterScope(immer2) {
    return currentScope = createScope(currentScope, immer2);
  }
  function revokeDraft(draft) {
    const state = draft[DRAFT_STATE];
    if (state.type_ === 0 || state.type_ === 1)
      state.revoke_();
    else
      state.revoked_ = true;
  }
  function processResult(result, scope) {
    scope.unfinalizedDrafts_ = scope.drafts_.length;
    const baseDraft = scope.drafts_[0];
    const isReplaced = result !== void 0 && result !== baseDraft;
    if (isReplaced) {
      if (baseDraft[DRAFT_STATE].modified_) {
        revokeScope(scope);
        die(4);
      }
      if (isDraftable(result)) {
        result = finalize(scope, result);
        if (!scope.parent_)
          maybeFreeze(scope, result);
      }
      if (scope.patches_) {
        getPlugin("Patches").generateReplacementPatches_(
          baseDraft[DRAFT_STATE].base_,
          result,
          scope.patches_,
          scope.inversePatches_
        );
      }
    } else {
      result = finalize(scope, baseDraft, []);
    }
    revokeScope(scope);
    if (scope.patches_) {
      scope.patchListener_(scope.patches_, scope.inversePatches_);
    }
    return result !== NOTHING ? result : void 0;
  }
  function finalize(rootScope, value, path) {
    if (isFrozen(value))
      return value;
    const useStrictIteration = rootScope.immer_.shouldUseStrictIteration();
    const state = value[DRAFT_STATE];
    if (!state) {
      each(
        value,
        (key, childValue) => finalizeProperty(rootScope, state, value, key, childValue, path),
        useStrictIteration
      );
      return value;
    }
    if (state.scope_ !== rootScope)
      return value;
    if (!state.modified_) {
      maybeFreeze(rootScope, state.base_, true);
      return state.base_;
    }
    if (!state.finalized_) {
      state.finalized_ = true;
      state.scope_.unfinalizedDrafts_--;
      const result = state.copy_;
      let resultEach = result;
      let isSet2 = false;
      if (state.type_ === 3) {
        resultEach = new Set(result);
        result.clear();
        isSet2 = true;
      }
      each(
        resultEach,
        (key, childValue) => finalizeProperty(
          rootScope,
          state,
          result,
          key,
          childValue,
          path,
          isSet2
        ),
        useStrictIteration
      );
      maybeFreeze(rootScope, result, false);
      if (path && rootScope.patches_) {
        getPlugin("Patches").generatePatches_(
          state,
          path,
          rootScope.patches_,
          rootScope.inversePatches_
        );
      }
    }
    return state.copy_;
  }
  function finalizeProperty(rootScope, parentState, targetObject, prop, childValue, rootPath, targetIsSet) {
    if (childValue == null) {
      return;
    }
    if (typeof childValue !== "object" && !targetIsSet) {
      return;
    }
    const childIsFrozen = isFrozen(childValue);
    if (childIsFrozen && !targetIsSet) {
      return;
    }
    if (childValue === targetObject)
      die(5);
    if (isDraft(childValue)) {
      const path = rootPath && parentState && parentState.type_ !== 3 && // Set objects are atomic since they have no keys.
      !has(parentState.assigned_, prop) ? rootPath.concat(prop) : void 0;
      const res = finalize(rootScope, childValue, path);
      set(targetObject, prop, res);
      if (isDraft(res)) {
        rootScope.canAutoFreeze_ = false;
      } else
        return;
    } else if (targetIsSet) {
      targetObject.add(childValue);
    }
    if (isDraftable(childValue) && !childIsFrozen) {
      if (!rootScope.immer_.autoFreeze_ && rootScope.unfinalizedDrafts_ < 1) {
        return;
      }
      if (parentState && parentState.base_ && parentState.base_[prop] === childValue && childIsFrozen) {
        return;
      }
      finalize(rootScope, childValue);
      if ((!parentState || !parentState.scope_.parent_) && typeof prop !== "symbol" && (isMap(targetObject) ? targetObject.has(prop) : Object.prototype.propertyIsEnumerable.call(targetObject, prop)))
        maybeFreeze(rootScope, childValue);
    }
  }
  function maybeFreeze(scope, value, deep = false) {
    if (!scope.parent_ && scope.immer_.autoFreeze_ && scope.canAutoFreeze_) {
      freeze(value, deep);
    }
  }
  function createProxyProxy(base, parent) {
    const isArray = Array.isArray(base);
    const state = {
      type_: isArray ? 1 : 0,
      // Track which produce call this is associated with.
      scope_: parent ? parent.scope_ : getCurrentScope(),
      // True for both shallow and deep changes.
      modified_: false,
      // Used during finalization.
      finalized_: false,
      // Track which properties have been assigned (true) or deleted (false).
      assigned_: {},
      // The parent draft state.
      parent_: parent,
      // The base state.
      base_: base,
      // The base proxy.
      draft_: null,
      // set below
      // The base copy with any updated values.
      copy_: null,
      // Called by the `produce` function.
      revoke_: null,
      isManual_: false
    };
    let target = state;
    let traps = objectTraps;
    if (isArray) {
      target = [state];
      traps = arrayTraps;
    }
    const { revoke, proxy } = Proxy.revocable(target, traps);
    state.draft_ = proxy;
    state.revoke_ = revoke;
    return proxy;
  }
  var objectTraps = {
    get(state, prop) {
      if (prop === DRAFT_STATE)
        return state;
      const source = latest(state);
      if (!has(source, prop)) {
        return readPropFromProto(state, source, prop);
      }
      const value = source[prop];
      if (state.finalized_ || !isDraftable(value)) {
        return value;
      }
      if (value === peek(state.base_, prop)) {
        prepareCopy(state);
        return state.copy_[prop] = createProxy(value, state);
      }
      return value;
    },
    has(state, prop) {
      return prop in latest(state);
    },
    ownKeys(state) {
      return Reflect.ownKeys(latest(state));
    },
    set(state, prop, value) {
      const desc = getDescriptorFromProto(latest(state), prop);
      if (desc?.set) {
        desc.set.call(state.draft_, value);
        return true;
      }
      if (!state.modified_) {
        const current2 = peek(latest(state), prop);
        const currentState = current2?.[DRAFT_STATE];
        if (currentState && currentState.base_ === value) {
          state.copy_[prop] = value;
          state.assigned_[prop] = false;
          return true;
        }
        if (is(value, current2) && (value !== void 0 || has(state.base_, prop)))
          return true;
        prepareCopy(state);
        markChanged(state);
      }
      if (state.copy_[prop] === value && // special case: handle new props with value 'undefined'
      (value !== void 0 || prop in state.copy_) || // special case: NaN
      Number.isNaN(value) && Number.isNaN(state.copy_[prop]))
        return true;
      state.copy_[prop] = value;
      state.assigned_[prop] = true;
      return true;
    },
    deleteProperty(state, prop) {
      if (peek(state.base_, prop) !== void 0 || prop in state.base_) {
        state.assigned_[prop] = false;
        prepareCopy(state);
        markChanged(state);
      } else {
        delete state.assigned_[prop];
      }
      if (state.copy_) {
        delete state.copy_[prop];
      }
      return true;
    },
    // Note: We never coerce `desc.value` into an Immer draft, because we can't make
    // the same guarantee in ES5 mode.
    getOwnPropertyDescriptor(state, prop) {
      const owner = latest(state);
      const desc = Reflect.getOwnPropertyDescriptor(owner, prop);
      if (!desc)
        return desc;
      return {
        writable: true,
        configurable: state.type_ !== 1 || prop !== "length",
        enumerable: desc.enumerable,
        value: owner[prop]
      };
    },
    defineProperty() {
      die(11);
    },
    getPrototypeOf(state) {
      return getPrototypeOf(state.base_);
    },
    setPrototypeOf() {
      die(12);
    }
  };
  var arrayTraps = {};
  each(objectTraps, (key, fn) => {
    arrayTraps[key] = function() {
      arguments[0] = arguments[0][0];
      return fn.apply(this, arguments);
    };
  });
  arrayTraps.deleteProperty = function(state, prop) {
    if (isNaN(parseInt(prop)))
      die(13);
    return arrayTraps.set.call(this, state, prop, void 0);
  };
  arrayTraps.set = function(state, prop, value) {
    if (prop !== "length" && isNaN(parseInt(prop)))
      die(14);
    return objectTraps.set.call(this, state[0], prop, value, state[0]);
  };
  function peek(draft, prop) {
    const state = draft[DRAFT_STATE];
    const source = state ? latest(state) : draft;
    return source[prop];
  }
  function readPropFromProto(state, source, prop) {
    const desc = getDescriptorFromProto(source, prop);
    return desc ? `value` in desc ? desc.value : (
      // This is a very special case, if the prop is a getter defined by the
      // prototype, we should invoke it with the draft as context!
      desc.get?.call(state.draft_)
    ) : void 0;
  }
  function getDescriptorFromProto(source, prop) {
    if (!(prop in source))
      return void 0;
    let proto = getPrototypeOf(source);
    while (proto) {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (desc)
        return desc;
      proto = getPrototypeOf(proto);
    }
    return void 0;
  }
  function markChanged(state) {
    if (!state.modified_) {
      state.modified_ = true;
      if (state.parent_) {
        markChanged(state.parent_);
      }
    }
  }
  function prepareCopy(state) {
    if (!state.copy_) {
      state.copy_ = shallowCopy(
        state.base_,
        state.scope_.immer_.useStrictShallowCopy_
      );
    }
  }
  var Immer2 = class {
    constructor(config) {
      this.autoFreeze_ = true;
      this.useStrictShallowCopy_ = false;
      this.useStrictIteration_ = true;
      this.produce = (base, recipe, patchListener) => {
        if (typeof base === "function" && typeof recipe !== "function") {
          const defaultBase = recipe;
          recipe = base;
          const self = this;
          return function curriedProduce(base2 = defaultBase, ...args) {
            return self.produce(base2, (draft) => recipe.call(this, draft, ...args));
          };
        }
        if (typeof recipe !== "function")
          die(6);
        if (patchListener !== void 0 && typeof patchListener !== "function")
          die(7);
        let result;
        if (isDraftable(base)) {
          const scope = enterScope(this);
          const proxy = createProxy(base, void 0);
          let hasError = true;
          try {
            result = recipe(proxy);
            hasError = false;
          } finally {
            if (hasError)
              revokeScope(scope);
            else
              leaveScope(scope);
          }
          usePatchesInScope(scope, patchListener);
          return processResult(result, scope);
        } else if (!base || typeof base !== "object") {
          result = recipe(base);
          if (result === void 0)
            result = base;
          if (result === NOTHING)
            result = void 0;
          if (this.autoFreeze_)
            freeze(result, true);
          if (patchListener) {
            const p = [];
            const ip = [];
            getPlugin("Patches").generateReplacementPatches_(base, result, p, ip);
            patchListener(p, ip);
          }
          return result;
        } else
          die(1, base);
      };
      this.produceWithPatches = (base, recipe) => {
        if (typeof base === "function") {
          return (state, ...args) => this.produceWithPatches(state, (draft) => base(draft, ...args));
        }
        let patches, inversePatches;
        const result = this.produce(base, recipe, (p, ip) => {
          patches = p;
          inversePatches = ip;
        });
        return [result, patches, inversePatches];
      };
      if (typeof config?.autoFreeze === "boolean")
        this.setAutoFreeze(config.autoFreeze);
      if (typeof config?.useStrictShallowCopy === "boolean")
        this.setUseStrictShallowCopy(config.useStrictShallowCopy);
      if (typeof config?.useStrictIteration === "boolean")
        this.setUseStrictIteration(config.useStrictIteration);
    }
    createDraft(base) {
      if (!isDraftable(base))
        die(8);
      if (isDraft(base))
        base = current(base);
      const scope = enterScope(this);
      const proxy = createProxy(base, void 0);
      proxy[DRAFT_STATE].isManual_ = true;
      leaveScope(scope);
      return proxy;
    }
    finishDraft(draft, patchListener) {
      const state = draft && draft[DRAFT_STATE];
      if (!state || !state.isManual_)
        die(9);
      const { scope_: scope } = state;
      usePatchesInScope(scope, patchListener);
      return processResult(void 0, scope);
    }
    /**
     * Pass true to automatically freeze all copies created by Immer.
     *
     * By default, auto-freezing is enabled.
     */
    setAutoFreeze(value) {
      this.autoFreeze_ = value;
    }
    /**
     * Pass true to enable strict shallow copy.
     *
     * By default, immer does not copy the object descriptors such as getter, setter and non-enumrable properties.
     */
    setUseStrictShallowCopy(value) {
      this.useStrictShallowCopy_ = value;
    }
    /**
     * Pass false to use faster iteration that skips non-enumerable properties
     * but still handles symbols for compatibility.
     *
     * By default, strict iteration is enabled (includes all own properties).
     */
    setUseStrictIteration(value) {
      this.useStrictIteration_ = value;
    }
    shouldUseStrictIteration() {
      return this.useStrictIteration_;
    }
    applyPatches(base, patches) {
      let i;
      for (i = patches.length - 1; i >= 0; i--) {
        const patch = patches[i];
        if (patch.path.length === 0 && patch.op === "replace") {
          base = patch.value;
          break;
        }
      }
      if (i > -1) {
        patches = patches.slice(i + 1);
      }
      const applyPatchesImpl = getPlugin("Patches").applyPatches_;
      if (isDraft(base)) {
        return applyPatchesImpl(base, patches);
      }
      return this.produce(
        base,
        (draft) => applyPatchesImpl(draft, patches)
      );
    }
  };
  function createProxy(value, parent) {
    const draft = isMap(value) ? getPlugin("MapSet").proxyMap_(value, parent) : isSet(value) ? getPlugin("MapSet").proxySet_(value, parent) : createProxyProxy(value, parent);
    const scope = parent ? parent.scope_ : getCurrentScope();
    scope.drafts_.push(draft);
    return draft;
  }
  function current(value) {
    if (!isDraft(value))
      die(10, value);
    return currentImpl(value);
  }
  function currentImpl(value) {
    if (!isDraftable(value) || isFrozen(value))
      return value;
    const state = value[DRAFT_STATE];
    let copy;
    let strict = true;
    if (state) {
      if (!state.modified_)
        return state.base_;
      state.finalized_ = true;
      copy = shallowCopy(value, state.scope_.immer_.useStrictShallowCopy_);
      strict = state.scope_.immer_.shouldUseStrictIteration();
    } else {
      copy = shallowCopy(value, true);
    }
    each(
      copy,
      (key, childValue) => {
        set(copy, key, currentImpl(childValue));
      },
      strict
    );
    if (state) {
      state.finalized_ = false;
    }
    return copy;
  }
  function enablePatches() {
    const errorOffset = 16;
    if (true) {
      errors.push(
        'Sets cannot have "replace" patches.',
        function(op) {
          return "Unsupported patch operation: " + op;
        },
        function(path) {
          return "Cannot apply patch, path doesn't resolve: " + path;
        },
        "Patching reserved attributes like __proto__, prototype and constructor is not allowed"
      );
    }
    const REPLACE = "replace";
    const ADD = "add";
    const REMOVE = "remove";
    function generatePatches_(state, basePath, patches, inversePatches) {
      switch (state.type_) {
        case 0:
        case 2:
          return generatePatchesFromAssigned(
            state,
            basePath,
            patches,
            inversePatches
          );
        case 1:
          return generateArrayPatches(state, basePath, patches, inversePatches);
        case 3:
          return generateSetPatches(
            state,
            basePath,
            patches,
            inversePatches
          );
      }
    }
    function generateArrayPatches(state, basePath, patches, inversePatches) {
      let { base_, assigned_ } = state;
      let copy_ = state.copy_;
      if (copy_.length < base_.length) {
        ;
        [base_, copy_] = [copy_, base_];
        [patches, inversePatches] = [inversePatches, patches];
      }
      for (let i = 0; i < base_.length; i++) {
        if (assigned_[i] && copy_[i] !== base_[i]) {
          const path = basePath.concat([i]);
          patches.push({
            op: REPLACE,
            path,
            // Need to maybe clone it, as it can in fact be the original value
            // due to the base/copy inversion at the start of this function
            value: clonePatchValueIfNeeded(copy_[i])
          });
          inversePatches.push({
            op: REPLACE,
            path,
            value: clonePatchValueIfNeeded(base_[i])
          });
        }
      }
      for (let i = base_.length; i < copy_.length; i++) {
        const path = basePath.concat([i]);
        patches.push({
          op: ADD,
          path,
          // Need to maybe clone it, as it can in fact be the original value
          // due to the base/copy inversion at the start of this function
          value: clonePatchValueIfNeeded(copy_[i])
        });
      }
      for (let i = copy_.length - 1; base_.length <= i; --i) {
        const path = basePath.concat([i]);
        inversePatches.push({
          op: REMOVE,
          path
        });
      }
    }
    function generatePatchesFromAssigned(state, basePath, patches, inversePatches) {
      const { base_, copy_ } = state;
      each(state.assigned_, (key, assignedValue) => {
        const origValue = get(base_, key);
        const value = get(copy_, key);
        const op = !assignedValue ? REMOVE : has(base_, key) ? REPLACE : ADD;
        if (origValue === value && op === REPLACE)
          return;
        const path = basePath.concat(key);
        patches.push(op === REMOVE ? { op, path } : { op, path, value });
        inversePatches.push(
          op === ADD ? { op: REMOVE, path } : op === REMOVE ? { op: ADD, path, value: clonePatchValueIfNeeded(origValue) } : { op: REPLACE, path, value: clonePatchValueIfNeeded(origValue) }
        );
      });
    }
    function generateSetPatches(state, basePath, patches, inversePatches) {
      let { base_, copy_ } = state;
      let i = 0;
      base_.forEach((value) => {
        if (!copy_.has(value)) {
          const path = basePath.concat([i]);
          patches.push({
            op: REMOVE,
            path,
            value
          });
          inversePatches.unshift({
            op: ADD,
            path,
            value
          });
        }
        i++;
      });
      i = 0;
      copy_.forEach((value) => {
        if (!base_.has(value)) {
          const path = basePath.concat([i]);
          patches.push({
            op: ADD,
            path,
            value
          });
          inversePatches.unshift({
            op: REMOVE,
            path,
            value
          });
        }
        i++;
      });
    }
    function generateReplacementPatches_(baseValue, replacement, patches, inversePatches) {
      patches.push({
        op: REPLACE,
        path: [],
        value: replacement === NOTHING ? void 0 : replacement
      });
      inversePatches.push({
        op: REPLACE,
        path: [],
        value: baseValue
      });
    }
    function applyPatches_(draft, patches) {
      patches.forEach((patch) => {
        const { path, op } = patch;
        let base = draft;
        for (let i = 0; i < path.length - 1; i++) {
          const parentType = getArchtype(base);
          let p = path[i];
          if (typeof p !== "string" && typeof p !== "number") {
            p = "" + p;
          }
          if ((parentType === 0 || parentType === 1) && (p === "__proto__" || p === "constructor"))
            die(errorOffset + 3);
          if (typeof base === "function" && p === "prototype")
            die(errorOffset + 3);
          base = get(base, p);
          if (typeof base !== "object")
            die(errorOffset + 2, path.join("/"));
        }
        const type = getArchtype(base);
        const value = deepClonePatchValue(patch.value);
        const key = path[path.length - 1];
        switch (op) {
          case REPLACE:
            switch (type) {
              case 2:
                return base.set(key, value);
              case 3:
                die(errorOffset);
              default:
                return base[key] = value;
            }
          case ADD:
            switch (type) {
              case 1:
                return key === "-" ? base.push(value) : base.splice(key, 0, value);
              case 2:
                return base.set(key, value);
              case 3:
                return base.add(value);
              default:
                return base[key] = value;
            }
          case REMOVE:
            switch (type) {
              case 1:
                return base.splice(key, 1);
              case 2:
                return base.delete(key);
              case 3:
                return base.delete(patch.value);
              default:
                return delete base[key];
            }
          default:
            die(errorOffset + 1, op);
        }
      });
      return draft;
    }
    function deepClonePatchValue(obj) {
      if (!isDraftable(obj))
        return obj;
      if (Array.isArray(obj))
        return obj.map(deepClonePatchValue);
      if (isMap(obj))
        return new Map(
          Array.from(obj.entries()).map(([k, v]) => [k, deepClonePatchValue(v)])
        );
      if (isSet(obj))
        return new Set(Array.from(obj).map(deepClonePatchValue));
      const cloned = Object.create(getPrototypeOf(obj));
      for (const key in obj)
        cloned[key] = deepClonePatchValue(obj[key]);
      if (has(obj, DRAFTABLE))
        cloned[DRAFTABLE] = obj[DRAFTABLE];
      return cloned;
    }
    function clonePatchValueIfNeeded(obj) {
      if (isDraft(obj)) {
        return deepClonePatchValue(obj);
      } else
        return obj;
    }
    loadPlugin("Patches", {
      applyPatches_,
      generatePatches_,
      generateReplacementPatches_
    });
  }
  var immer = new Immer2();
  var produce = immer.produce;
  var produceWithPatches = /* @__PURE__ */ immer.produceWithPatches.bind(
    immer
  );
  var applyPatches = /* @__PURE__ */ immer.applyPatches.bind(immer);

  // src/core/index.ts
  var core_exports = {};
  __export(core_exports, {
    ASSET_STORAGE_POLICIES: () => ASSET_STORAGE_POLICIES,
    BRANCH_COLORS: () => BRANCH_COLORS,
    COALESCE_MS: () => COALESCE_MS,
    COLOR_CHOICES: () => COLOR_CHOICES,
    CONFIRM_DELETE_OVER: () => CONFIRM_DELETE_OVER,
    CONNECTOR_STYLES: () => CONNECTOR_STYLES,
    DEFAULT_ASSET_STORAGE_POLICY: () => DEFAULT_ASSET_STORAGE_POLICY,
    DEFAULT_ASSET_THRESHOLD_MB: () => DEFAULT_ASSET_THRESHOLD_MB,
    DEFAULT_CONNECTOR: () => DEFAULT_CONNECTOR,
    DEFAULT_FONT_STACK: () => DEFAULT_FONT_STACK,
    DEFAULT_NODE_THEME: () => DEFAULT_NODE_THEME,
    DEFAULT_PREFERENCES: () => DEFAULT_PREFERENCES,
    DEFAULT_TYPOGRAPHY: () => DEFAULT_TYPOGRAPHY,
    DEFAULT_VIEW_ORIENTATION: () => DEFAULT_VIEW_ORIENTATION,
    DRAFT_DEBOUNCE_MS: () => DRAFT_DEBOUNCE_MS,
    FONT_CSS_FORMAT_MAP: () => FONT_CSS_FORMAT_MAP,
    FONT_EXTENSIONS: () => FONT_EXTENSIONS,
    FONT_MIME_MAP: () => FONT_MIME_MAP,
    FORMAT: () => FORMAT,
    GLOBAL_UNFILED_ID: () => GLOBAL_UNFILED_ID,
    InvalidSettingsError: () => InvalidSettingsError,
    LINK_LABEL: () => LINK_LABEL,
    LINK_LABEL_RE: () => LINK_LABEL_RE,
    LINK_TYPES: () => LINK_TYPES,
    MAX_EMBED_BYTES: () => MAX_EMBED_BYTES,
    MAX_FONTS: () => MAX_FONTS,
    MAX_FONT_BYTES: () => MAX_FONT_BYTES,
    MEDIA_EXT_RE: () => MEDIA_EXT_RE,
    MEDIA_LABEL: () => MEDIA_LABEL,
    NODE_CLIP_PREFIX: () => NODE_CLIP_PREFIX,
    NODE_THEMES: () => NODE_THEMES,
    PICKER_ID_PROJECT: () => PICKER_ID_PROJECT,
    PICKER_ID_WORKSPACE: () => PICKER_ID_WORKSPACE,
    PROJECTS_REGISTRY_FILE: () => PROJECTS_REGISTRY_FILE,
    PROJECT_FILE_NAME: () => PROJECT_FILE_NAME,
    RESERVED_SHORTCUTS: () => RESERVED_SHORTCUTS,
    RISKY_SHORTCUTS: () => RISKY_SHORTCUTS,
    SETTINGS_SCHEMA_VERSION: () => SETTINGS_SCHEMA_VERSION,
    SHORTCUT_ACTIONS: () => SHORTCUT_ACTIONS,
    SHORTCUT_BY_ID: () => SHORTCUT_BY_ID,
    TOAST_MS: () => TOAST_MS,
    TYPOGRAPHY_ROLES: () => TYPOGRAPHY_ROLES,
    TYPOGRAPHY_ROLE_LABELS: () => TYPOGRAPHY_ROLE_LABELS,
    UNDO_LIMIT: () => UNDO_LIMIT,
    UNDO_TOAST_MS: () => UNDO_TOAST_MS,
    VERSION: () => VERSION,
    VIEW_ORIENTATIONS: () => VIEW_ORIENTATIONS,
    WRITEBACK_TOAST_MS: () => WRITEBACK_TOAST_MS,
    allowedConnectorsForView: () => allowedConnectorsForView,
    applyAddAsset: () => applyAddAsset,
    applyDeleteAxisDraft: () => applyDeleteAxisDraft,
    applyDeleteNodesDraft: () => applyDeleteNodesDraft,
    applyDeletePageDraft: () => applyDeletePageDraft,
    applyDuplicateDraft: () => applyDuplicateDraft,
    applyEmbedPathAssets: () => applyEmbedPathAssets,
    applyMarkdownImportToStore: () => applyMarkdownImportToStore,
    applyMoveNodesDraft: () => applyMoveNodesDraft,
    applyParsedOutlineToStore: () => applyParsedOutlineToStore,
    applyPasteToDraft: () => applyPasteToDraft,
    applyRemoveMedia: () => applyRemoveMedia,
    asPath: () => asPath,
    asUrl: () => asUrl,
    assetUsage: () => assetUsage,
    baseName: () => baseName,
    branchColor: () => branchColor,
    buildDocOrderMap: () => buildDocOrderMap,
    buildMarkdownExport: () => buildMarkdownExport,
    buildOutlineTree: () => buildOutlineTree,
    buildShortcutHitMap: () => buildShortcutHitMap,
    bus: () => bus,
    canContain: () => canContain,
    classifyPasteText: () => classifyPasteText,
    cleanEntryName: () => cleanEntryName,
    cnNum: () => cnNum,
    collectMediaRefs: () => collectMediaRefs,
    colorChoicesForTheme: () => colorChoicesForTheme,
    colorLabelsForTheme: () => colorLabelsForTheme,
    comboFromEvent: () => comboFromEvent,
    computeAutoTidyPositions: () => computeAutoTidyPositions,
    computeDeleteAxisPlan: () => computeDeleteAxisPlan,
    computeDeletePagePlan: () => computeDeletePagePlan,
    computeDeletePlan: () => computeDeletePlan,
    computeFreeformSnap: () => computeFreeformSnap,
    computeMovePlan: () => computeMovePlan,
    computePrintTypographyPt: () => computePrintTypographyPt,
    connectorStyle: () => connectorStyle,
    containerList: () => containerList,
    createBus: () => createBus,
    createEmptyNode: () => createEmptyNode,
    createNameDeduper: () => createNameDeduper,
    createPageRecord: () => createPageRecord,
    createSlugger: () => createSlugger,
    createStore: () => createStore,
    decodeDestPath: () => decodeDestPath,
    decodeNodeClipMarker: () => decodeNodeClipMarker,
    dedupeMdName: () => dedupeMdName,
    defaultAppSettings: () => defaultAppSettings,
    defaultShortcutBindings: () => defaultShortcutBindings,
    defaultTypography: () => defaultTypography,
    describeLink: () => describeLink,
    docOrder: () => docOrder,
    effectiveConnectorForView: () => effectiveConnectorForView,
    emptyProject: () => emptyProject,
    encodeDestPath: () => encodeDestPath,
    encodeNodeClipMarker: () => encodeNodeClipMarker,
    encodeWebDest: () => encodeWebDest,
    eqProject: () => eqProject,
    escapeHeadingTitle: () => escapeHeadingTitle,
    escapeLinkText: () => escapeLinkText,
    escapeMarkdownBody: () => escapeMarkdownBody,
    escapePlainLine: () => escapePlainLine,
    excerpt: () => excerpt,
    expandExportSelectionForLinks: () => expandExportSelectionForLinks,
    exportMarkdown: () => exportMarkdown,
    ext: () => ext,
    extractClipboardData: () => extractClipboardData,
    findAxis: () => findAxis,
    findInlineRefs: () => findInlineRefs,
    findNextFreeSlot: () => findNextFreeSlot,
    findNode: () => findNode,
    findPage: () => findPage,
    findShortcutConflict: () => findShortcutConflict,
    formatBrokenLinkReason: () => formatBrokenLinkReason,
    formatBrokenLinkText: () => formatBrokenLinkText,
    formatCombo: () => formatCombo,
    formatSize: () => formatSize,
    formatTargetLocation: () => formatTargetLocation,
    formatTime: () => formatTime,
    fromFileUrl: () => fromFileUrl,
    getNodeTheme: () => getNodeTheme,
    guessMime: () => guessMime,
    hasOwn: () => hasOwn,
    indexProject: () => indexProject,
    insertChildDraft: () => insertChildDraft,
    insertNodeToAxisDraft: () => insertNodeToAxisDraft,
    insertSiblingDraft: () => insertSiblingDraft,
    insertUnfiledDraft: () => insertUnfiledDraft,
    inspectMarkdownFolderEntries: () => inspectMarkdownFolderEntries,
    inspectMarkdownZipEntries: () => inspectMarkdownZipEntries,
    instantiateClipboard: () => instantiateClipboard,
    isAbsoluteLocalPath: () => isAbsoluteLocalPath,
    isAllowedFontFormat: () => isAllowedFontFormat,
    isAudioMime: () => isAudioMime,
    isBrokenLinkText: () => isBrokenLinkText,
    isImageMime: () => isImageMime,
    isInitialBlankProject: () => isInitialBlankProject,
    isInside: () => isInside,
    isLocalMediaDest: () => isLocalMediaDest,
    isMarkdownName: () => isMarkdownName,
    isModifierKey: () => isModifierKey,
    isReservedShortcut: () => isReservedShortcut,
    isRiskyShortcut: () => isRiskyShortcut,
    isVideoMime: () => isVideoMime,
    keywords: () => keywords,
    lineDiff: () => lineDiff2,
    linkIsValid: () => linkIsValid,
    locateNode: () => locateNode,
    matchNode: () => matchNode,
    matchShortcutAction: () => matchShortcutAction,
    mediaKind: () => mediaKind,
    mediaKindFromLabel: () => mediaKindFromLabel,
    mediaKindFromName: () => mediaKindFromName,
    mediaKindOfFile: () => mediaKindOfFile,
    mergeProjects: () => mergeProjects,
    nextPageTitle: () => nextPageTitle,
    nodePath: () => nodePath,
    nodeThemeId: () => nodeThemeId,
    normalizeAppSettings: () => normalizeAppSettings,
    normalizeCombo: () => normalizeCombo,
    normalizeNewlines: () => normalizeNewlines,
    normalizeProject: () => normalizeProject,
    normalizeWebTarget: () => normalizeWebTarget,
    pageOrder: () => pageOrder,
    parseAppSettingsJson: () => parseAppSettingsJson,
    parseBrokenLinkText: () => parseBrokenLinkText,
    parseInlineLinkAt: () => parseInlineLinkAt,
    parseLinkLine: () => parseLinkLine,
    parseMarkdown: () => parseMarkdown,
    parseOutline: () => parseOutline,
    precheckMarkdownExport: () => precheckMarkdownExport,
    prepareAddAsset: () => prepareAddAsset,
    prepareMarkdownImport: () => prepareMarkdownImport,
    pruneLinksInDraft: () => pruneLinksInDraft,
    relativePath: () => relativePath,
    renderDowngradedTitle: () => renderDowngradedTitle,
    resolveRelativePath: () => resolveRelativePath,
    safeFileName: () => safeFileName,
    safeMdName: () => safeMdName,
    sanitizeWebTarget: () => sanitizeWebTarget,
    searchNodes: () => searchNodes,
    serializeAppSettings: () => serializeAppSettings,
    setOwn: () => setOwn,
    shade: () => shade,
    slugify: () => slugify,
    stripMdExt: () => stripMdExt,
    subtreeIds: () => subtreeIds,
    tint: () => tint,
    toFileUrl: () => toFileUrl,
    toProjectFromMarkdownImport: () => toProjectFromMarkdownImport,
    topmost: () => topmost,
    trimBlankLines: () => trimBlankLines,
    uid: () => uid,
    unescapeHeadingTitle: () => unescapeHeadingTitle,
    unescapeLinkText: () => unescapeLinkText,
    unescapeMarkdownBody: () => unescapeMarkdownBody,
    unescapePlainLine: () => unescapePlainLine,
    unfiledContainerId: () => unfiledContainerId,
    uniqueSlug: () => uniqueSlug,
    validateShortcutBinding: () => validateShortcutBinding,
    viewOrientation: () => viewOrientation
  });

  // src/core/constants.ts
  var FORMAT = "timeline-edit";
  var VERSION = 4;
  var UNDO_LIMIT = 100;
  var COALESCE_MS = 500;
  var MAX_EMBED_BYTES = 200 * 1024 * 1024;
  var CONFIRM_DELETE_OVER = 5;
  var DRAFT_DEBOUNCE_MS = 1e3;
  var TOAST_MS = 3200;
  var UNDO_TOAST_MS = 6e3;
  var WRITEBACK_TOAST_MS = 12e3;
  var BRANCH_COLORS = [
    "#e8837e",
    // 珊瑚红
    "#f0a86a",
    // 杏橙
    "#f1cf7a",
    // 鹅黄
    "#8fc7a4",
    // 薄荷绿
    "#7fb4d6",
    // 天蓝
    "#b49bd4",
    // 淡紫
    "#e59bb8",
    // 粉
    "#9fc3c0"
    // 青灰
  ];
  var COLOR_CHOICES = ["", ...BRANCH_COLORS];
  var NODE_THEMES = [
    {
      id: "default",
      label: "经典柔和",
      desc: "温润均衡的经典八色，适合大多数时间轴",
      colors: BRANCH_COLORS,
      colorLabels: ["珊瑚红", "杏橙", "鹅黄", "薄荷绿", "天蓝", "淡紫", "粉", "青灰"]
    },
    {
      id: "morandi",
      label: "莫兰迪雾灰",
      desc: "低饱和柔和灰调，适合历史、学术与档案梳理",
      colors: ["#d69e96", "#dbb494", "#dcd09e", "#a3bfa8", "#9ab3c6", "#b3a6c4", "#cfa8b8", "#a8bdbb"],
      colorLabels: ["雾玫瑰", "暖沙棕", "麦秆黄", "鼠尾草", "雾霾蓝", "灰薰衣草", "干枯玫瑰", "豆青灰"]
    },
    {
      id: "ocean",
      label: "晴空海岸",
      desc: "清爽通透的蓝绿冷调，适合研发、产品与工程路线",
      colors: ["#6ec3d8", "#7ab2e8", "#85d1b8", "#92a8e5", "#76cfc7", "#a9b8d9", "#9ad49f", "#f2c47e"],
      colorLabels: ["晴空青", "海湾蓝", "碧海绿", "矢车菊蓝", "松石绿", "冰川灰蓝", "海藻绿", "暖阳砂金"]
    },
    {
      id: "forest",
      label: "山林草木",
      desc: "自然沉稳的草木大地色，适合纪实、文化与自然脉络",
      colors: ["#88c498", "#a8cc7c", "#74bba8", "#d9bc78", "#e09f76", "#c9938b", "#9dbba6", "#b8b094"],
      colorLabels: ["新叶绿", "嫩苔绿", "竹青", "秋麦金", "陶土橙", "红杉木", "冷杉灰绿", "原木褐"]
    },
    {
      id: "sunset",
      label: "暖阳秋叶",
      desc: "温暖明快的暖色组合，适合人物传记、叙事与活动策划",
      colors: ["#ef8a80", "#f4a46a", "#f3c96b", "#e898b0", "#d69ad8", "#e3ad8b", "#c4b87a", "#92c4b0"],
      colorLabels: ["晚霞红", "落日橙", "琥珀黄", "山茶粉", "暮光紫", "蜜桃杏", "橄榄金", "青玉绿"]
    },
    {
      id: "vivid",
      label: "明快活力",
      desc: "鲜明高辨识度配色，适合汇报展示与头脑风暴",
      colors: ["#f47973", "#f79e52", "#f5cc57", "#6fd195", "#63b4f0", "#9d8df2", "#f085b6", "#5ec9c6"],
      colorLabels: ["亮珊瑚", "活力橙", "明黄", "翠绿", "晴天蓝", "鸢尾紫", "火龙果粉", "青碧"]
    }
  ];
  var DEFAULT_NODE_THEME = "default";
  var CONNECTOR_STYLES = [
    { id: "curve", label: "曲线" },
    { id: "rounded", label: "圆角折线" },
    { id: "orthogonal", label: "直角折线" },
    { id: "straight", label: "斜折线" }
  ];
  var DEFAULT_CONNECTOR = "curve";
  var LINK_TYPES = ["web", "node", "axis", "file"];
  var VIEW_ORIENTATIONS = [
    { id: "vertical", label: "纵向" },
    { id: "horizontal", label: "横向" },
    { id: "fishbone", label: "鱼骨图" }
  ];
  var DEFAULT_VIEW_ORIENTATION = "vertical";
  var PICKER_ID_PROJECT = "timeline-edit-project";
  var PICKER_ID_WORKSPACE = "timeline-edit-workspace";
  var PROJECT_FILE_NAME = "timeline.json";
  var PROJECTS_REGISTRY_FILE = "projects.json";
  var ASSET_STORAGE_POLICIES = ["threshold", "ask", "copy", "link"];
  var DEFAULT_ASSET_STORAGE_POLICY = "threshold";
  var DEFAULT_ASSET_THRESHOLD_MB = 50;
  var GLOBAL_UNFILED_ID = "unfiled:__global__";

  // node_modules/nanoid/index.browser.js
  var random = (bytes) => crypto.getRandomValues(new Uint8Array(bytes));
  var customRandom = (alphabet, defaultSize, getRandom) => {
    let safeByteCutoff = 256 - 256 % alphabet.length;
    if (safeByteCutoff === 256) {
      let mask = alphabet.length - 1;
      return (size = defaultSize) => {
        if (!size) return "";
        let id = "";
        while (true) {
          let bytes = getRandom(size);
          let j = size;
          while (j--) {
            id += alphabet[bytes[j] & mask];
            if (id.length >= size) return id;
          }
        }
      };
    }
    let step = Math.ceil(1.6 * 256 * defaultSize / safeByteCutoff);
    return (size = defaultSize) => {
      if (!size) return "";
      let id = "";
      while (true) {
        let bytes = getRandom(step);
        let j = step;
        while (j--) {
          if (bytes[j] < safeByteCutoff) {
            id += alphabet[bytes[j] % alphabet.length];
            if (id.length >= size) return id;
          }
        }
      }
    };
  };
  var customAlphabet = (alphabet, size = 21) => customRandom(alphabet, size | 0, random);

  // src/core/utils/id.ts
  var generateId = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 12);
  function uid(prefix = "id") {
    return `${prefix || "id"}_${generateId()}`;
  }

  // src/core/utils/format.ts
  var MIME_MAP = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    svg: "image/svg+xml",
    avif: "image/avif",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    m4v: "video/x-m4v",
    ogv: "video/ogg",
    mkv: "video/x-matroska",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    aac: "audio/aac",
    flac: "audio/flac",
    opus: "audio/opus"
  };
  var CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  function formatSize(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  function formatTime(value, withDate = false) {
    if (value === null || value === void 0 || value === "") return "";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => n < 10 ? `0${n}` : String(n);
    const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    if (!withDate) return clock;
    return `${date.getMonth() + 1}-${date.getDate()} ${clock}`;
  }
  function ext(name) {
    const m = /\.([^.]+)$/.exec(name || "");
    return m?.[1] ? m[1].toLowerCase() : "";
  }
  function cnNum(n) {
    const num = Math.floor(Number(n));
    if (!Number.isFinite(num) || num < 0) return String(n);
    if (num < 10) return CN_DIGITS[num] ?? String(num);
    if (num < 100) {
      const tens = Math.floor(num / 10);
      const ones = num % 10;
      const head = tens === 1 ? "十" : `${CN_DIGITS[tens] ?? ""}十`;
      return head + (ones ? CN_DIGITS[ones] ?? "" : "");
    }
    return String(num);
  }
  function guessMime(name, fallback) {
    const extension = ext(name);
    if (extension && hasOwn(MIME_MAP, extension)) {
      const hit = MIME_MAP[extension];
      if (typeof hit === "string") return hit;
    }
    return fallback || "application/octet-stream";
  }
  function isImageMime(mime) {
    return /^image\//.test(mime || "");
  }
  function isVideoMime(mime) {
    return /^video\//.test(mime || "");
  }
  function isAudioMime(mime) {
    return /^audio\//.test(mime || "");
  }
  function mediaKind(mime) {
    if (isImageMime(mime)) return "image";
    if (isVideoMime(mime)) return "video";
    if (isAudioMime(mime)) return "audio";
    return "other";
  }
  function mediaKindOfFile(file) {
    const byMime = mediaKind(file.type);
    if (byMime !== "other") return byMime;
    return mediaKind(guessMime(file.name));
  }
  function safeFileName(name) {
    return String(name || "未命名").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+|\.+$/g, "").slice(0, 80) || "未命名";
  }
  function setOwn(record, key, value) {
    if (isDraft(record)) {
      if (key === "__proto__") {
        throw new Error("非法标识符：__proto__");
      }
      record[key] = value;
      return;
    }
    Object.defineProperty(record, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  function hasOwn(record, key) {
    return Object.hasOwn(record, key);
  }

  // src/core/utils/color.ts
  function nodeThemeId(value) {
    const found = NODE_THEMES.find((t) => t.id === value);
    return found ? found.id : DEFAULT_NODE_THEME;
  }
  function getNodeTheme(themeId) {
    const id = nodeThemeId(themeId);
    return NODE_THEMES.find((t) => t.id === id) ?? NODE_THEMES[0];
  }
  function branchColor(index, themeId) {
    const colors = getNodeTheme(themeId).colors;
    const len = colors.length;
    const idx = (index % len + len) % len;
    return colors[idx] ?? colors[0];
  }
  function colorChoicesForTheme(themeId) {
    return ["", ...getNodeTheme(themeId).colors];
  }
  function colorLabelsForTheme(themeId) {
    return ["自动", ...getNodeTheme(themeId).colorLabels];
  }
  function mixColor(hex, target, amount) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
    if (!m?.[1]) return hex;
    const n = Number.parseInt(m[1], 16);
    const mix = (c) => Math.round(c + (target - c) * amount);
    const parts = [n >> 16 & 255, n >> 8 & 255, n & 255].map(
      (c) => `0${mix(c).toString(16)}`.slice(-2)
    );
    return `#${parts.join("")}`;
  }
  function tint(hex, amount) {
    return mixColor(hex, 255, amount);
  }
  function shade(hex, amount) {
    return mixColor(hex, 0, amount);
  }
  function connectorStyle(value) {
    const found = CONNECTOR_STYLES.find((s) => s.id === value);
    return found ? found.id : DEFAULT_CONNECTOR;
  }
  function viewOrientation(value) {
    const found = VIEW_ORIENTATIONS.find((v) => v.id === value);
    return found ? found.id : DEFAULT_VIEW_ORIENTATION;
  }
  var VERTICAL_CONNECTORS = [
    "curve",
    "rounded",
    "orthogonal",
    "straight"
  ];
  var HORIZONTAL_CONNECTORS = ["rounded", "orthogonal"];
  var FISHBONE_CONNECTORS = [];
  function allowedConnectorsForView(view) {
    if (view === "horizontal") return HORIZONTAL_CONNECTORS;
    if (view === "fishbone") return FISHBONE_CONNECTORS;
    return VERTICAL_CONNECTORS;
  }
  function effectiveConnectorForView(view, style) {
    if (view === "horizontal") {
      return style === "orthogonal" ? "orthogonal" : "rounded";
    }
    return connectorStyle(style);
  }

  // src/core/utils/bus.ts
  function createBus() {
    const listeners = /* @__PURE__ */ new Map();
    return {
      on(name, fn) {
        let set2 = listeners.get(name);
        if (!set2) {
          set2 = /* @__PURE__ */ new Set();
          listeners.set(name, set2);
        }
        const handler = fn;
        set2.add(handler);
        return () => {
          set2?.delete(handler);
        };
      },
      emit(name, payload) {
        const set2 = listeners.get(name);
        if (!set2) return;
        for (const fn of set2) {
          try {
            fn(payload);
          } catch (err) {
            console.error(err);
          }
        }
      }
    };
  }
  var bus = createBus();

  // src/core/model/tree.ts
  var MAX_TRAVERSAL_STEPS = 5e6;
  var TRAVERSAL_LIMIT_ERROR = "节点层级或数量超出安全上限，操作已中止";
  function emptyProject(nowIso3, viewDefaults) {
    const now = nowIso3 || (/* @__PURE__ */ new Date()).toISOString();
    const pageId = uid("pg");
    const axisId = uid("ax");
    return {
      format: FORMAT,
      version: VERSION,
      meta: {
        title: "未命名项目",
        createdAt: now,
        updatedAt: now
      },
      viewState: {
        view: viewDefaults?.view ?? DEFAULT_VIEW_ORIENTATION,
        activePage: pageId,
        connector: viewDefaults?.connector ?? DEFAULT_CONNECTOR,
        collapsed: {},
        theme: viewDefaults?.theme ?? DEFAULT_NODE_THEME,
        favoriteAxes: []
      },
      assets: {},
      pages: [
        {
          id: pageId,
          title: "页面一",
          axes: [{ id: axisId, title: "主时间轴", nodes: [] }],
          unfiled: [],
          unfiledPos: {}
        }
      ],
      nodes: {},
      globalUnfiled: [],
      globalUnfiledPos: {}
    };
  }
  function createEmptyNode(id = uid("nd")) {
    return {
      id,
      title: "",
      body: "",
      time: "",
      color: "",
      media: [],
      links: [],
      children: []
    };
  }
  function findPage(content, pageId) {
    if (!pageId) return null;
    return content.pages.find((p) => p.id === pageId) ?? null;
  }
  function findAxis(content, axisId) {
    if (!axisId) return null;
    for (const page of content.pages) {
      for (let i = 0; i < page.axes.length; i++) {
        const axis = page.axes[i];
        if (axis && axis.id === axisId) {
          return { page, axis, index: i };
        }
      }
    }
    return null;
  }
  function findNode(content, nodeId) {
    if (!nodeId || !hasOwn(content.nodes, nodeId)) return null;
    return content.nodes[nodeId] ?? null;
  }
  function locateNode(content, targetId) {
    if (!targetId || !hasOwn(content.nodes, targetId)) return null;
    const scanStack = (initial) => {
      const stack = initial;
      const seen = /* @__PURE__ */ new Set();
      let steps = 0;
      while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS) {
        const frame = stack.pop();
        const idx = frame.list.indexOf(targetId);
        if (idx >= 0) {
          return {
            list: frame.list,
            index: idx,
            parentId: frame.parentId,
            axisId: frame.axisId,
            pageId: frame.pageId,
            unfiled: frame.unfiled,
            globalUnfiled: frame.globalUnfiled
          };
        }
        for (let i = frame.list.length - 1; i >= 0; i--) {
          const childId = frame.list[i];
          if (!childId || seen.has(childId) || !hasOwn(content.nodes, childId)) continue;
          seen.add(childId);
          const childNode = content.nodes[childId];
          if (childNode && childNode.children.length > 0) {
            stack.push({
              list: childNode.children,
              parentId: childId,
              axisId: frame.axisId,
              pageId: frame.pageId,
              unfiled: frame.unfiled,
              globalUnfiled: frame.globalUnfiled
            });
          }
        }
      }
      if (stack.length > 0) {
        throw new Error(TRAVERSAL_LIMIT_ERROR);
      }
      return null;
    };
    for (const page of content.pages) {
      const frames = [];
      for (let i = page.axes.length - 1; i >= 0; i--) {
        const ax = page.axes[i];
        if (ax) {
          frames.push({
            list: ax.nodes,
            parentId: null,
            axisId: ax.id,
            pageId: page.id,
            unfiled: false
          });
        }
      }
      frames.push({
        list: page.unfiled,
        parentId: null,
        axisId: null,
        pageId: page.id,
        unfiled: true
      });
      const hit = scanStack(frames);
      if (hit) return hit;
    }
    if (Array.isArray(content.globalUnfiled) && content.globalUnfiled.length > 0) {
      const firstPageId = content.pages[0]?.id ?? "";
      return scanStack([
        {
          list: content.globalUnfiled,
          parentId: null,
          axisId: null,
          pageId: firstPageId,
          unfiled: true,
          globalUnfiled: true
        }
      ]);
    }
    return null;
  }
  function unfiledContainerId(pageId) {
    return `unfiled:${pageId}`;
  }
  function containerList(content, containerId) {
    if (!containerId) return null;
    if (containerId === GLOBAL_UNFILED_ID) {
      if (!content.globalUnfiled) {
        content.globalUnfiled = [];
      }
      return content.globalUnfiled;
    }
    if (containerId.startsWith("unfiled:")) {
      const pageId = containerId.slice("unfiled:".length);
      const page = findPage(content, pageId);
      return page ? page.unfiled : null;
    }
    const ax = findAxis(content, containerId);
    if (ax) return ax.axis.nodes;
    const node = findNode(content, containerId);
    return node ? node.children : null;
  }
  function subtreeIds(content, rootId) {
    if (!hasOwn(content.nodes, rootId)) return [];
    const result = [];
    const seen = /* @__PURE__ */ new Set();
    const stack = [rootId];
    let steps = 0;
    while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS) {
      const id = stack.pop();
      if (seen.has(id) || !hasOwn(content.nodes, id)) continue;
      seen.add(id);
      result.push(id);
      const node = content.nodes[id];
      if (node) {
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (cid) stack.push(cid);
        }
      }
    }
    if (stack.length > 0) {
      throw new Error(TRAVERSAL_LIMIT_ERROR);
    }
    return result;
  }
  function isInside(content, nodeId, ancestorId) {
    if (nodeId === ancestorId) return true;
    if (!hasOwn(content.nodes, ancestorId) || !hasOwn(content.nodes, nodeId)) return false;
    const seen = /* @__PURE__ */ new Set();
    const stack = [ancestorId];
    let steps = 0;
    while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS) {
      const cur = stack.pop();
      if (cur === nodeId) return true;
      if (seen.has(cur) || !hasOwn(content.nodes, cur)) continue;
      seen.add(cur);
      const node = content.nodes[cur];
      if (node) {
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (cid) stack.push(cid);
        }
      }
    }
    if (stack.length > 0) {
      throw new Error(TRAVERSAL_LIMIT_ERROR);
    }
    return false;
  }
  function pageOrder(content, pageId) {
    const page = findPage(content, pageId);
    if (!page) return [];
    const order = [];
    const pushRoots = (roots) => {
      const stack = [];
      for (let i = roots.length - 1; i >= 0; i--) {
        const r = roots[i];
        if (r) stack.push(r);
      }
      const seen = /* @__PURE__ */ new Set();
      let steps = 0;
      while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS) {
        const id = stack.pop();
        if (seen.has(id)) continue;
        const node = findNode(content, id);
        if (!node) continue;
        seen.add(id);
        order.push(id);
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (cid) stack.push(cid);
        }
      }
      if (stack.length > 0) {
        throw new Error(TRAVERSAL_LIMIT_ERROR);
      }
    };
    for (const axis of page.axes) {
      pushRoots(axis.nodes);
    }
    pushRoots(page.unfiled);
    return order;
  }
  function buildDocOrderMap(content) {
    const map = /* @__PURE__ */ new Map();
    let cursor = 0;
    for (const page of content.pages) {
      const ids = pageOrder(content, page.id);
      for (const id of ids) {
        if (!map.has(id)) {
          map.set(id, cursor++);
        }
      }
    }
    return map;
  }
  function docOrder(content, nodeId) {
    let cursor = 0;
    for (const page of content.pages) {
      const ids = pageOrder(content, page.id);
      for (const id of ids) {
        if (id === nodeId) return cursor;
        cursor++;
      }
    }
    return Number.MAX_SAFE_INTEGER;
  }
  function topmost(content, ids) {
    const valid = [];
    const seen = /* @__PURE__ */ new Set();
    for (const id of ids) {
      if (id && hasOwn(content.nodes, id) && !seen.has(id)) {
        seen.add(id);
        valid.push(id);
      }
    }
    if (valid.length <= 1) return valid;
    const descendants = /* @__PURE__ */ new Set();
    for (const id of valid) {
      if (descendants.has(id)) continue;
      const sub = subtreeIds(content, id);
      for (let i = 1; i < sub.length; i++) {
        const desc = sub[i];
        if (desc) descendants.add(desc);
      }
    }
    return valid.filter((id) => !descendants.has(id));
  }
  function canContain(content, containerId, ids) {
    if (!containerList(content, containerId)) return false;
    if (hasOwn(content.nodes, containerId)) {
      for (const id of ids) {
        if (isInside(content, containerId, id)) return false;
      }
    }
    return true;
  }
  function assetUsage(content, assetId) {
    let count = 0;
    for (const id of Object.keys(content.nodes)) {
      const node = content.nodes[id];
      if (!node) continue;
      for (const m of node.media) {
        if (m.asset === assetId) count++;
      }
    }
    return count;
  }
  function nextPageTitle(content) {
    const used = new Set(content.pages.map((p) => p.title));
    for (let n = 1; n <= 999; n++) {
      const candidate = `页面${cnNum(n)}`;
      if (!used.has(candidate)) return candidate;
    }
    return `页面${content.pages.length + 1}`;
  }
  function isInitialBlankProject(content) {
    if (Object.keys(content.nodes).length > 0) return false;
    if (Object.keys(content.assets).length > 0) return false;
    if (Array.isArray(content.globalUnfiled) && content.globalUnfiled.length > 0) return false;
    if (content.pages.length !== 1) return false;
    const page = content.pages[0];
    if (!page || page.title !== "页面一" || page.unfiled.length > 0) return false;
    if (page.axes.length !== 1) return false;
    const axis = page.axes[0];
    if (!axis || axis.title !== "主时间轴" || axis.nodes.length > 0) return false;
    return true;
  }

  // node_modules/valibot/dist/index.mjs
  var store$4;
  var DEFAULT_CONFIG = {
    lang: void 0,
    message: void 0,
    abortEarly: void 0,
    abortPipeEarly: void 0
  };
  // @__NO_SIDE_EFFECTS__
  function getGlobalConfig(config$1) {
    if (!config$1 && !store$4) return DEFAULT_CONFIG;
    return {
      lang: config$1?.lang ?? store$4?.lang,
      message: config$1?.message,
      abortEarly: config$1?.abortEarly ?? store$4?.abortEarly,
      abortPipeEarly: config$1?.abortPipeEarly ?? store$4?.abortPipeEarly
    };
  }
  var store$3;
  // @__NO_SIDE_EFFECTS__
  function getGlobalMessage(lang) {
    return store$3?.get(lang);
  }
  var store$2;
  // @__NO_SIDE_EFFECTS__
  function getSchemaMessage(lang) {
    return store$2?.get(lang);
  }
  var store$1;
  // @__NO_SIDE_EFFECTS__
  function getSpecificMessage(reference, lang) {
    return store$1?.get(reference)?.get(lang);
  }
  // @__NO_SIDE_EFFECTS__
  function _stringify(input) {
    const type = typeof input;
    if (type === "string") return `"${input}"`;
    if (type === "number" || type === "bigint" || type === "boolean") return `${input}`;
    if (type === "object" || type === "function") return (input && Object.getPrototypeOf(input)?.constructor?.name) ?? "null";
    return type;
  }
  function _addIssue(context, label, dataset, config$1, other2) {
    const input = other2 && "input" in other2 ? other2.input : dataset.value;
    const expected = other2?.expected ?? context.expects ?? null;
    const received = other2?.received ?? /* @__PURE__ */ _stringify(input);
    const issue = {
      kind: context.kind,
      type: context.type,
      input,
      expected,
      received,
      message: `Invalid ${label}: ${expected ? `Expected ${expected} but r` : "R"}eceived ${received}`,
      requirement: context.requirement,
      path: other2?.path,
      issues: other2?.issues,
      lang: config$1.lang,
      abortEarly: config$1.abortEarly,
      abortPipeEarly: config$1.abortPipeEarly
    };
    const isSchema = context.kind === "schema";
    const message$1 = other2?.message ?? context.message ?? /* @__PURE__ */ getSpecificMessage(context.reference, issue.lang) ?? (isSchema ? /* @__PURE__ */ getSchemaMessage(issue.lang) : null) ?? config$1.message ?? /* @__PURE__ */ getGlobalMessage(issue.lang);
    if (message$1 !== void 0) issue.message = typeof message$1 === "function" ? message$1(issue) : message$1;
    if (isSchema) dataset.typed = false;
    if (dataset.issues) dataset.issues.push(issue);
    else dataset.issues = [issue];
  }
  // @__NO_SIDE_EFFECTS__
  function _isSameValueZero(value1, value2) {
    return value1 === value2 || Number.isNaN(value1) && Number.isNaN(value2);
  }
  function _standardSchema(schema) {
    schema["~standard"] = {
      version: 1,
      vendor: "valibot",
      validate: (value$1) => schema["~run"]({ value: value$1 }, /* @__PURE__ */ getGlobalConfig())
    };
    return schema;
  }
  var ValiError = class extends Error {
    /**
    * Creates a Valibot error with useful information.
    *
    * @param issues The error issues.
    */
    constructor(issues) {
      super(issues[0].message);
      this.name = "ValiError";
      this.issues = issues;
    }
  };
  var EMOJI_REGEX = new RegExp("^(?:[\\u{1F1E6}-\\u{1F1FF}]{2}|\\u{1F3F4}[\\u{E0061}-\\u{E007A}]{2}[\\u{E0030}-\\u{E0039}\\u{E0061}-\\u{E007A}]{1,3}\\u{E007F}|(?:\\p{Emoji}\\uFE0F\\u20E3?|\\p{Emoji_Modifier_Base}\\p{Emoji_Modifier}?|(?![\\p{Emoji_Modifier_Base}\\u{1F1E6}-\\u{1F1FF}])\\p{Emoji_Presentation})(?:\\u200D(?:\\p{Emoji}\\uFE0F\\u20E3?|\\p{Emoji_Modifier_Base}\\p{Emoji_Modifier}?|(?![\\p{Emoji_Modifier_Base}\\u{1F1E6}-\\u{1F1FF}])\\p{Emoji_Presentation}))*)+$", "u");
  // @__NO_SIDE_EFFECTS__
  function getFallback(schema, dataset, config$1) {
    return typeof schema.fallback === "function" ? schema.fallback(dataset, config$1) : schema.fallback;
  }
  // @__NO_SIDE_EFFECTS__
  function getDefault(schema, dataset, config$1) {
    return typeof schema.default === "function" ? schema.default(dataset, config$1) : schema.default;
  }
  // @__NO_SIDE_EFFECTS__
  function custom(check$1, message$1) {
    return _standardSchema({
      kind: "schema",
      type: "custom",
      reference: custom,
      expects: "unknown",
      async: false,
      check: check$1,
      message: message$1,
      "~run"(dataset, config$1) {
        if (this.check(dataset.value)) dataset.typed = true;
        else _addIssue(this, "type", dataset, config$1);
        return dataset;
      }
    });
  }
  // @__NO_SIDE_EFFECTS__
  function literal(literal_, message$1) {
    return _standardSchema({
      kind: "schema",
      type: "literal",
      reference: literal,
      expects: /* @__PURE__ */ _stringify(literal_),
      async: false,
      literal: literal_,
      message: message$1,
      "~run"(dataset, config$1) {
        if (/* @__PURE__ */ _isSameValueZero(dataset.value, this.literal)) dataset.typed = true;
        else _addIssue(this, "type", dataset, config$1);
        return dataset;
      }
    });
  }
  // @__NO_SIDE_EFFECTS__
  function number(message$1) {
    return _standardSchema({
      kind: "schema",
      type: "number",
      reference: number,
      expects: "number",
      async: false,
      message: message$1,
      "~run"(dataset, config$1) {
        if (typeof dataset.value === "number" && !isNaN(dataset.value)) dataset.typed = true;
        else _addIssue(this, "type", dataset, config$1);
        return dataset;
      }
    });
  }
  // @__NO_SIDE_EFFECTS__
  function object(entries$1, message$1) {
    return _standardSchema({
      kind: "schema",
      type: "object",
      reference: object,
      expects: "Object",
      async: false,
      entries: entries$1,
      message: message$1,
      "~run"(dataset, config$1) {
        const input = dataset.value;
        if (input && typeof input === "object") {
          dataset.typed = true;
          dataset.value = {};
          for (const key in this.entries) {
            const valueSchema = this.entries[key];
            const isKeyPresent = key in input;
            if (isKeyPresent || (valueSchema.type === "exact_optional" || valueSchema.type === "optional" || valueSchema.type === "nullish") && valueSchema.default !== void 0) {
              const value$1 = isKeyPresent ? input[key] : /* @__PURE__ */ getDefault(valueSchema);
              const valueDataset = valueSchema["~run"]({ value: value$1 }, config$1);
              if (valueDataset.issues) {
                const pathItem = {
                  type: "object",
                  origin: "value",
                  input,
                  key,
                  value: value$1
                };
                for (const issue of valueDataset.issues) {
                  if (issue.path) issue.path.unshift(pathItem);
                  else issue.path = [pathItem];
                  dataset.issues?.push(issue);
                }
                if (!dataset.issues) dataset.issues = valueDataset.issues;
                if (config$1.abortEarly) {
                  dataset.typed = false;
                  break;
                }
              }
              if (!valueDataset.typed) dataset.typed = false;
              dataset.value[key] = valueDataset.value;
            } else if (valueSchema.fallback !== void 0) dataset.value[key] = /* @__PURE__ */ getFallback(valueSchema);
            else if (valueSchema.type !== "exact_optional" && valueSchema.type !== "optional" && valueSchema.type !== "nullish") {
              _addIssue(this, "key", dataset, config$1, {
                input: void 0,
                expected: `"${key}"`,
                path: [{
                  type: "object",
                  origin: "key",
                  input,
                  key,
                  value: input[key]
                }]
              });
              if (config$1.abortEarly) break;
            }
          }
        } else _addIssue(this, "type", dataset, config$1);
        return dataset;
      }
    });
  }
  function parse(schema, input, config$1) {
    const dataset = schema["~run"]({ value: input }, /* @__PURE__ */ getGlobalConfig(config$1));
    if (dataset.issues) throw new ValiError(dataset.issues);
    return dataset.value;
  }
  // @__NO_SIDE_EFFECTS__
  function safeParse(schema, input, config$1) {
    const dataset = schema["~run"]({ value: input }, /* @__PURE__ */ getGlobalConfig(config$1));
    return {
      typed: dataset.typed,
      success: !dataset.issues,
      output: dataset.value,
      issues: dataset.issues
    };
  }

  // src/core/markdown/escape.ts
  var LINK_LABEL = "**链接：**";
  var MEDIA_LABEL = "**媒体：**";
  var LINK_LABEL_RE = /^[ ]{0,3}\*\*(链接|媒体)[：:]?\*\*[ \t]*$/;
  var MEDIA_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|mp4|webm|mov|m4v|ogv|mkv|mp3|wav|ogg|m4a|aac|flac|opus)$/i;
  var ESCAPE_HEAD_RE = /^( {0,3})([#>`~=+\-*_\\\[!<])/;
  var ESCAPE_BODY_RE = /^( {0,3})\\([#>`~=+\-*_\\\[!<])/;
  var BROKEN_LINK_PREFIX = "〔失效链接：";
  var BROKEN_LINK_SUFFIX = "〕";
  var BROKEN_LINK_RE = /^([\s\S]*?)〔失效链接：([\s\S]+)〕$/;
  function normalizeNewlines(text) {
    return String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  }
  function trimBlankLines(text) {
    const lines = text.split("\n");
    while (lines.length > 0 && !(lines[0] ?? "").trim()) lines.shift();
    while (lines.length > 0 && !(lines[lines.length - 1] ?? "").trim()) lines.pop();
    return lines.join("\n");
  }
  function stripMdExt(name) {
    return String(name ?? "").replace(/\.(md|markdown)$/i, "");
  }
  function isMarkdownName(name) {
    return /\.(md|markdown)$/i.test(String(name ?? ""));
  }
  function baseName(name) {
    const parts = String(name ?? "").replace(/\\/g, "/").split("/");
    return parts[parts.length - 1] ?? "";
  }
  function cleanEntryName(name) {
    const normalized = String(name ?? "").replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/^\/+/, "");
    if (!normalized) return "";
    if (/^[a-zA-Z]:/.test(normalized)) return "";
    const segments = normalized.split("/");
    if (segments.includes("..")) return "";
    return normalized;
  }
  function mediaKindFromName(name) {
    const kind = mediaKind(guessMime(name));
    return kind === "other" ? "file" : kind;
  }
  var CONTROL_CHARS_RE = /[\r\n\t\x00-\x1f]/g;
  var EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
  var HTTP_SCHEME_RE = /^https?:/i;
  function escapeHeadingTitle(title) {
    const s = String(title ?? "").replace(/\r\n?/g, " ").replace(/\n/g, " ").trim();
    return s.replace(/\\/g, "\\\\").replace(/#/g, "\\#");
  }
  function unescapeHeadingTitle(title) {
    const s = String(title ?? "");
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      if (ch === "\\" && i + 1 < s.length) {
        const next = s.charAt(i + 1);
        if (next === "\\" || next === "#") {
          out += next;
          i++;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }
  function escapeLinkText(text) {
    return String(text ?? "").replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]").replace(/\r\n?/g, " ").replace(/\n/g, " ");
  }
  function unescapeLinkText(text) {
    const s = String(text ?? "");
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      if (ch === "\\" && i + 1 < s.length) {
        const next = s.charAt(i + 1);
        if (next === "\\" || next === "[" || next === "]") {
          out += next;
          i++;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }
  function escapePlainLine(line) {
    const m = ESCAPE_HEAD_RE.exec(line);
    if (!m) return line;
    const lead = m[1] ?? "";
    return `${lead}\\${line.slice(lead.length)}`;
  }
  function unescapePlainLine(line) {
    const m = ESCAPE_BODY_RE.exec(line);
    if (!m) return line;
    const lead = m[1] ?? "";
    return `${lead}${line.slice(lead.length + 1)}`;
  }
  function escapeMarkdownBody(text) {
    return String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map(escapePlainLine).join("\n");
  }
  function unescapeMarkdownBody(text) {
    return String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map(unescapePlainLine).join("\n");
  }
  function renderDowngradedTitle(title) {
    const t = String(title || "未命名节点").replace(/\r\n?/g, " ").replace(/\n/g, " ").replace(/\*/g, "\\*");
    const line = `**${t}**`;
    return LINK_LABEL_RE.test(line) ? `\\${line}` : line;
  }
  function formatTargetLocation(info) {
    if (info.kind === "node") {
      const where = info.unfiled ? "未归类节点" : info.axisTitle ? `时间轴《${info.axisTitle}》${info.pageTitle ? `（页面《${info.pageTitle}》）` : ""}` : "";
      return `节点「${info.title}」${where ? `（${where}）` : ""}`;
    }
    return `时间轴《${info.axisTitle || info.title}》${info.pageTitle ? `（页面《${info.pageTitle}》）` : ""}`;
  }
  function formatBrokenLinkReason(detail) {
    switch (detail.kind) {
      case "deep-target":
        return `目标已降级为正文 → 节点「${detail.targetTitle}」（时间轴《${detail.targetAxisTitle}》）`;
      case "broken-node":
        return "目标节点不存在";
      case "external-node":
        return `目标未导出 → ${formatTargetLocation({
          kind: "node",
          title: detail.targetTitle,
          axisTitle: detail.targetAxisTitle,
          pageTitle: detail.targetPageTitle,
          unfiled: detail.targetUnfiled
        })}`;
      case "external-axis":
        return `目标未导出 → ${formatTargetLocation({
          kind: "axis",
          title: detail.targetAxisTitle,
          axisTitle: detail.targetAxisTitle,
          pageTitle: detail.targetPageTitle
        })}`;
      case "unimported-file":
        return `目标文件未一并导入（${detail.path}）`;
      case "missing-anchor":
        return `找不到标题锚点 #${detail.slug}`;
      case "missing-file-anchor":
        return `目标文件中找不到标题锚点 #${detail.slug}`;
      case "self-link":
        return "不能链接到节点自身";
      case "empty-target":
        return "链接地址为空";
      case "unknown-type":
        return "未知的链接类型";
    }
  }
  function formatBrokenLinkText(label, reasonOrDetail) {
    const reason = typeof reasonOrDetail === "string" ? reasonOrDetail : formatBrokenLinkReason(reasonOrDetail);
    return `${label}${BROKEN_LINK_PREFIX}${reason}${BROKEN_LINK_SUFFIX}`;
  }
  function isBrokenLinkText(text) {
    return parseBrokenLinkText(text) !== null;
  }
  function parseBrokenLinkText(text) {
    const s = String(text ?? "");
    const m = BROKEN_LINK_RE.exec(s);
    if (!m || !m[2]) return null;
    return {
      label: m[1] ?? "",
      reason: m[2]
    };
  }
  function encodeDestPath(path) {
    return String(path ?? "").split("/").map((seg) => {
      if (seg === "." || seg === "..") return seg;
      return seg.replace(/%/g, "%25").replace(/[ ()<>#?\[\]`"]/g, (ch) => {
        return `%${`0${ch.charCodeAt(0).toString(16).toUpperCase()}`.slice(-2)}`;
      });
    }).join("/");
  }
  function decodeDestPath(dest) {
    const s = String(dest ?? "");
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  }
  function sanitizeWebTarget(raw) {
    const cleaned = String(raw ?? "").replace(CONTROL_CHARS_RE, "").trim();
    if (!cleaned) return null;
    if (EXPLICIT_SCHEME_RE.test(cleaned) && !HTTP_SCHEME_RE.test(cleaned)) {
      return null;
    }
    return cleaned;
  }
  function encodeWebDest(url) {
    const safe = sanitizeWebTarget(url);
    if (!safe) return "";
    return safe.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/</g, "%3C").replace(/>/g, "%3E");
  }
  function normalizeWebTarget(target) {
    const s = sanitizeWebTarget(target);
    if (!s) return "";
    if (HTTP_SCHEME_RE.test(s)) return s;
    return `https://${s.replace(/^\/+/, "")}`;
  }
  function encodePathForUrl(path) {
    return String(path || "").replace(/\\/g, "/").split("/").map((seg, i) => {
      if (i === 0 && /^[A-Za-z]:$/.test(seg)) return seg;
      return encodeURIComponent(seg);
    }).join("/");
  }
  function toFileUrl(path) {
    const p = String(path ?? "").replace(/\\/g, "/");
    if (/^[A-Za-z]:\//.test(p)) return `file:///${encodePathForUrl(p)}`;
    if (p.startsWith("//")) return `file:${encodePathForUrl(p)}`;
    if (p.startsWith("/")) return `file://${encodePathForUrl(p)}`;
    return `file:///${encodePathForUrl(p)}`;
  }
  function fromFileUrl(dest) {
    const raw = String(dest ?? "");
    const host = /^file:\/\/([^/].*)$/i.exec(raw);
    if (host && host[1]) {
      return `\\\\${decodeDestPath(host[1]).replace(/\//g, "\\")}`;
    }
    let s = raw.replace(/^file:\/\//i, "");
    if (s.startsWith("/")) s = s.slice(1);
    const decoded = decodeDestPath(s);
    if (/^[A-Za-z]:\//.test(decoded)) return decoded.replace(/\//g, "\\");
    return decoded.startsWith("/") ? decoded : `/${decoded}`;
  }
  function isAbsoluteLocalPath(dest) {
    const s = String(dest ?? "");
    return /^[A-Za-z]:[\\/]/.test(s) || /^\\\\/.test(s) || s.startsWith("/") && !s.startsWith("//");
  }
  function relativePath(fromFile, toFile) {
    const fromDir = String(fromFile || "").split("/").slice(0, -1);
    const to = String(toFile || "").split("/");
    let common = 0;
    while (common < fromDir.length && common < to.length - 1 && fromDir[common] === to[common]) {
      common++;
    }
    const up = fromDir.length - common;
    const out = [];
    for (let i = 0; i < up; i++) out.push("..");
    const rest = to.slice(common).join("/");
    return `${out.length > 0 ? `${out.join("/")}/` : "./"}${rest}`;
  }
  function resolveRelativePath(fromFile, rel) {
    const base = String(fromFile || "").split("/").slice(0, -1);
    const parts = String(rel || "").replace(/\\/g, "/").split("/");
    for (const part of parts) {
      if (!part || part === ".") continue;
      if (part === "..") base.pop();
      else base.push(part);
    }
    return base.join("/");
  }
  function parseInlineLinkAt(text, start) {
    const image = text.charAt(start) === "!";
    const open = image ? start + 1 : start;
    if (text.charAt(open) !== "[") return null;
    let i = open + 1;
    let label = "";
    let closed = false;
    for (; i < text.length; i++) {
      const ch = text.charAt(i);
      if (ch === "\\" && i + 1 < text.length) {
        label += ch + text.charAt(i + 1);
        i++;
        continue;
      }
      if (ch === "[") return null;
      if (ch === "]") {
        closed = true;
        break;
      }
      label += ch;
    }
    if (!closed) return null;
    i++;
    if (text.charAt(i) !== "(") return null;
    i++;
    while (text.charAt(i) === " " || text.charAt(i) === "	") i++;
    let dest = "";
    if (text.charAt(i) === "<") {
      i++;
      let angleClosed = false;
      for (; i < text.length; i++) {
        const ac = text.charAt(i);
        if (ac === "\\" && i + 1 < text.length) {
          dest += text.charAt(i + 1);
          i++;
          continue;
        }
        if (ac === ">") {
          angleClosed = true;
          i++;
          break;
        }
        if (ac === "\n") return null;
        dest += ac;
      }
      if (!angleClosed) return null;
    } else {
      let depth = 0;
      for (; i < text.length; i++) {
        const c = text.charAt(i);
        if (c === "\\" && i + 1 < text.length) {
          dest += text.charAt(i + 1);
          i++;
          continue;
        }
        if (c === "(") {
          depth++;
          dest += c;
          continue;
        }
        if (c === ")") {
          if (depth === 0) break;
          depth--;
          dest += c;
          continue;
        }
        if (/\s/.test(c)) break;
        dest += c;
      }
    }
    while (text.charAt(i) === " " || text.charAt(i) === "	") i++;
    const q = text.charAt(i);
    if (q === '"' || q === "'") {
      i++;
      while (i < text.length && text.charAt(i) !== q) {
        if (text.charAt(i) === "\\" && i + 1 < text.length) i++;
        i++;
      }
      if (text.charAt(i) === q) i++;
      while (text.charAt(i) === " " || text.charAt(i) === "	") i++;
    }
    if (text.charAt(i) !== ")") return null;
    i++;
    return { image, label, dest, start, end: i };
  }
  function parseLinkLine(line) {
    const trimmed = String(line || "").trim();
    if (!trimmed) return null;
    const parsed = parseInlineLinkAt(trimmed, 0);
    if (!parsed) return null;
    if (trimmed.slice(parsed.end).trim()) return null;
    return parsed;
  }
  function findInlineRefs(text) {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const ch = text.charAt(i);
      if ((ch === "!" || ch === "[") && (i === 0 || text.charAt(i - 1) !== "\\")) {
        const parsed = parseInlineLinkAt(text, i);
        if (parsed) {
          out.push(parsed);
          i = parsed.end;
          continue;
        }
      }
      i++;
    }
    return out;
  }
  function isLocalMediaDest(dest) {
    const d = String(dest ?? "");
    if (/^(https?:|data:|blob:)/i.test(d)) return false;
    const clean = d.split("#")[0]?.split("?")[0] ?? "";
    return MEDIA_EXT_RE.test(clean);
  }
  function mediaKindFromLabel(label) {
    const s = String(label ?? "").trim();
    if (/^视频(?:[：:]|$)/.test(s)) return "video";
    if (/^音频(?:[：:]|$)/.test(s)) return "audio";
    return "";
  }

  // src/core/model/schema.ts
  var PlainObjectSchema = custom(
    (input) => typeof input === "object" && input !== null && !Array.isArray(input),
    "项目文件内容为空或不是有效的 JSON"
  );
  var HeaderSchema = object({
    format: literal(FORMAT),
    version: number()
  });
  function isPlainObject2(val) {
    return typeof val === "object" && val !== null && !Array.isArray(val);
  }
  function asString(val, fallback = "") {
    if (val === null || val === void 0) return fallback;
    return typeof val === "string" ? val : String(val);
  }
  function normalizeProject(rawInput) {
    const objCheck = safeParse(PlainObjectSchema, rawInput);
    if (!objCheck.success) {
      throw new Error("项目文件内容为空或不是有效的 JSON");
    }
    const raw = objCheck.output;
    if (raw.format !== FORMAT) {
      throw new Error(
        `这不是时间轴编辑工具的项目文件（format 字段为 ${JSON.stringify(raw.format)}）`
      );
    }
    const rawVer = raw.version;
    const numVer = typeof rawVer === "number" ? rawVer : typeof rawVer === "string" && rawVer.trim() !== "" ? Number(rawVer) : Number.NaN;
    if (!Number.isFinite(numVer) || !Number.isInteger(numVer) || numVer < 1) {
      throw new Error("项目文件缺少有效的版本号");
    }
    if (numVer < VERSION) {
      throw new Error(
        `该项目为旧版格式（文件版本 ${numVer}），当前 v1.0 仅支持版本 ${VERSION}`
      );
    }
    if (numVer > VERSION) {
      throw new Error(
        `该项目由更新版本的工具创建（文件版本 ${numVer}，当前程序支持到 ${VERSION}），请升级工具后再打开`
      );
    }
    parse(HeaderSchema, { format: raw.format, version: numVer });
    const warnings = [];
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const rawMeta = isPlainObject2(raw.meta) ? raw.meta : {};
    const createdAt = asString(rawMeta.createdAt, now) || now;
    const updatedAt = asString(rawMeta.updatedAt, createdAt) || createdAt;
    const meta = {
      title: asString(rawMeta.title, "未命名项目") || "未命名项目",
      createdAt,
      updatedAt
    };
    const assets = {};
    const usedAssetFiles = /* @__PURE__ */ new Set();
    const isUnsafeAssetFile = (file) => {
      if (!file || /[\x00-\x1f]/.test(file) || file.includes("\\")) return true;
      if (file.startsWith("/") || /^[a-zA-Z]:/.test(file)) return true;
      return file.split("/").includes("..");
    };
    if (isPlainObject2(raw.assets)) {
      for (const id of Object.keys(raw.assets)) {
        if (!id) continue;
        const item = raw.assets[id];
        if (!isPlainObject2(item)) continue;
        const name = asString(item.name, id) || id;
        const mime = typeof item.mime === "string" && item.mime || guessMime(name);
        const mode = item.mode === "path" ? "path" : "embed";
        const path = asString(item.path, "");
        const rawFile = typeof item.file === "string" ? item.file : "";
        let file = "";
        if (mode === "embed") {
          const unsafe = isUnsafeAssetFile(rawFile);
          const dup = !unsafe && usedAssetFiles.has(rawFile.toLowerCase());
          if (!rawFile || unsafe || dup) {
            const safeBase = id.replace(/[^a-zA-Z0-9_-]/g, "_") || "asset";
            const fileExt = (ext(name) || "bin").replace(/[^a-zA-Z0-9]/g, "") || "bin";
            let candidate = `assets/${safeBase}.${fileExt}`;
            let seq = 2;
            while (usedAssetFiles.has(candidate.toLowerCase())) {
              candidate = `assets/${safeBase}-${seq}.${fileExt}`;
              seq++;
            }
            file = candidate;
            if (rawFile) {
              warnings.push(`素材「${name}」的包内路径无效或重复，已自动修正为「${file}」`);
            }
          } else {
            file = rawFile;
          }
          usedAssetFiles.add(file.toLowerCase());
        }
        setOwn(assets, id, { name, mime, mode, path, file });
      }
    }
    const nodes = {};
    const legacyCollapsed = {};
    const allEntityIds = /* @__PURE__ */ new Set();
    if (raw.nodes !== void 0 && raw.nodes !== null) {
      if (!isPlainObject2(raw.nodes)) {
        throw new Error("项目节点表（nodes）的数据无效");
      }
      for (const id of Object.keys(raw.nodes)) {
        if (!id) continue;
        if (id.startsWith("unfiled:")) {
          throw new Error("实体 ID 不能使用保留前缀 unfiled:");
        }
        const item = raw.nodes[id];
        if (!isPlainObject2(item)) {
          throw new Error(`节点「${id}」的数据无效`);
        }
        allEntityIds.add(id);
        const media = [];
        if (Array.isArray(item.media)) {
          for (const m of item.media) {
            if (!isPlainObject2(m)) continue;
            const assetId = asString(m.asset, "");
            if (!assetId || !hasOwn(assets, assetId)) continue;
            media.push({
              asset: assetId,
              caption: asString(m.caption, "")
            });
          }
        }
        const rawLinks = [];
        if (Array.isArray(item.links)) {
          for (const l of item.links) {
            if (!isPlainObject2(l)) continue;
            const lType = asString(l.type, "");
            if (!LINK_TYPES.includes(lType)) continue;
            const target = asString(l.target, "");
            if (!target) continue;
            rawLinks.push({
              type: lType,
              target,
              label: asString(l.label, "")
            });
          }
        }
        const children = [];
        if (Array.isArray(item.children)) {
          for (const c of item.children) {
            if (typeof c === "string" && c.length > 0) {
              children.push(c);
            }
          }
        }
        if (item.collapsed === true) {
          setOwn(legacyCollapsed, id, true);
        }
        setOwn(nodes, id, {
          id,
          title: asString(item.title, ""),
          body: asString(item.body, ""),
          time: asString(item.time, ""),
          color: asString(item.color, ""),
          media,
          links: rawLinks,
          children
        });
      }
    }
    const pages = [];
    const seenPages = /* @__PURE__ */ new Set();
    const seenAxes = /* @__PURE__ */ new Set();
    if (Array.isArray(raw.pages)) {
      for (let pi = 0; pi < raw.pages.length; pi++) {
        const rp = raw.pages[pi];
        if (!isPlainObject2(rp)) continue;
        let pageId = asString(rp.id, "");
        if (!pageId) {
          pageId = uid("pg");
          while (allEntityIds.has(pageId)) pageId = uid("pg");
        }
        if (pageId.startsWith("unfiled:")) {
          throw new Error("实体 ID 不能使用保留前缀 unfiled:");
        }
        if (seenPages.has(pageId)) {
          throw new Error(`页面 ID 重复：${pageId}`);
        }
        if (allEntityIds.has(pageId)) {
          throw new Error(`项目结构已损坏：存在跨类型重复的 ID「${pageId}」`);
        }
        seenPages.add(pageId);
        allEntityIds.add(pageId);
        const pageTitle = asString(rp.title, "") || `页面${cnNum(pages.length + 1)}`;
        const axes = [];
        if (Array.isArray(rp.axes)) {
          for (let ai = 0; ai < rp.axes.length; ai++) {
            const ra = rp.axes[ai];
            if (!isPlainObject2(ra)) continue;
            let axisId = asString(ra.id, "");
            if (!axisId) {
              axisId = uid("ax");
              while (allEntityIds.has(axisId)) axisId = uid("ax");
            }
            if (axisId.startsWith("unfiled:")) {
              throw new Error("实体 ID 不能使用保留前缀 unfiled:");
            }
            if (seenAxes.has(axisId)) {
              throw new Error(`时间轴 ID 重复：${axisId}`);
            }
            if (allEntityIds.has(axisId)) {
              throw new Error(`项目结构已损坏：存在跨类型重复的 ID「${axisId}」`);
            }
            seenAxes.add(axisId);
            allEntityIds.add(axisId);
            const defaultAxisTitle = axes.length === 0 ? "主时间轴" : `时间轴 ${axes.length + 1}`;
            const axisTitle = asString(ra.title, "") || defaultAxisTitle;
            const axisNodes = [];
            if (Array.isArray(ra.nodes)) {
              for (const nid of ra.nodes) {
                if (typeof nid === "string" && hasOwn(nodes, nid)) {
                  axisNodes.push(nid);
                }
              }
            }
            axes.push({ id: axisId, title: axisTitle, nodes: axisNodes });
          }
        }
        if (axes.length === 0) {
          let fallbackAxisId = uid("ax");
          while (seenAxes.has(fallbackAxisId) || allEntityIds.has(fallbackAxisId)) {
            fallbackAxisId = uid("ax");
          }
          seenAxes.add(fallbackAxisId);
          allEntityIds.add(fallbackAxisId);
          axes.push({ id: fallbackAxisId, title: "主时间轴", nodes: [] });
        }
        const unfiled = [];
        if (Array.isArray(rp.unfiled)) {
          for (const nid of rp.unfiled) {
            if (typeof nid === "string" && hasOwn(nodes, nid)) {
              unfiled.push(nid);
            }
          }
        }
        const unfiledPos = {};
        if (isPlainObject2(rp.unfiledPos)) {
          for (const nid of unfiled) {
            if (!hasOwn(rp.unfiledPos, nid)) continue;
            const pos = rp.unfiledPos[nid];
            if (isPlainObject2(pos) && typeof pos.x === "number" && Number.isFinite(pos.x) && typeof pos.y === "number" && Number.isFinite(pos.y)) {
              setOwn(unfiledPos, nid, { x: Math.max(0, Math.round(pos.x)), y: Math.max(0, Math.round(pos.y)) });
            }
          }
        }
        pages.push({ id: pageId, title: pageTitle, axes, unfiled, unfiledPos });
      }
    }
    const globalUnfiled = [];
    if (Array.isArray(raw.globalUnfiled)) {
      for (const nid of raw.globalUnfiled) {
        if (typeof nid === "string" && hasOwn(nodes, nid)) {
          globalUnfiled.push(nid);
        }
      }
    }
    const globalUnfiledPos = {};
    if (isPlainObject2(raw.globalUnfiledPos)) {
      for (const nid of globalUnfiled) {
        if (!hasOwn(raw.globalUnfiledPos, nid)) continue;
        const pos = raw.globalUnfiledPos[nid];
        if (isPlainObject2(pos) && typeof pos.x === "number" && Number.isFinite(pos.x) && typeof pos.y === "number" && Number.isFinite(pos.y)) {
          setOwn(globalUnfiledPos, nid, { x: Math.max(0, Math.round(pos.x)), y: Math.max(0, Math.round(pos.y)) });
        }
      }
    }
    if (pages.length === 0) {
      const fallback = emptyProject(now);
      pages.push(...fallback.pages);
      warnings.push("项目里没有任何页面，已自动补一个空页面");
    }
    const visited = /* @__PURE__ */ new Set();
    const traverseRoots = (roots) => {
      const stack = [];
      for (let i = roots.length - 1; i >= 0; i--) {
        const r = roots[i];
        if (r !== void 0) stack.push(r);
      }
      while (stack.length > 0) {
        const id = stack.pop();
        if (!hasOwn(nodes, id)) {
          throw new Error(`节点结构已损坏：找不到节点「${id}」`);
        }
        if (visited.has(id)) {
          throw new Error(`节点结构已损坏：节点「${id}」被重复引用或形成了环`);
        }
        visited.add(id);
        const node = nodes[id];
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (!hasOwn(nodes, cid)) {
            throw new Error(`节点结构已损坏：找不到节点「${cid}」`);
          }
          stack.push(cid);
        }
      }
    };
    for (const page of pages) {
      for (const axis of page.axes) {
        traverseRoots(axis.nodes);
      }
      traverseRoots(page.unfiled);
    }
    traverseRoots(globalUnfiled);
    const allNodeIds = Object.keys(nodes);
    const unvisitedIds = allNodeIds.filter((id) => !visited.has(id));
    if (unvisitedIds.length > 0) {
      const unvisitedSet = new Set(unvisitedIds);
      const hasParentInUnvisited = /* @__PURE__ */ new Set();
      for (const id of unvisitedIds) {
        const node = nodes[id];
        for (const cid of node.children) {
          if (!hasOwn(nodes, cid)) {
            throw new Error(`节点结构已损坏：找不到节点「${cid}」`);
          }
          if (visited.has(cid)) {
            throw new Error(`节点结构已损坏：节点「${cid}」被重复引用或形成了环`);
          }
          if (unvisitedSet.has(cid)) {
            if (hasParentInUnvisited.has(cid)) {
              throw new Error(`节点结构已损坏：节点「${cid}」被重复引用或形成了环`);
            }
            hasParentInUnvisited.add(cid);
          }
        }
      }
      const orphanRoots = unvisitedIds.filter((id) => !hasParentInUnvisited.has(id));
      if (orphanRoots.length === 0) {
        throw new Error(`节点结构已损坏：节点「${unvisitedIds[0]}」被重复引用或形成了环`);
      }
      traverseRoots(orphanRoots);
      if (visited.size < allNodeIds.length) {
        const remaining = allNodeIds.find((id) => !visited.has(id));
        throw new Error(`节点结构已损坏：节点「${remaining}」被重复引用或形成了环`);
      }
      const firstPage = pages[0];
      firstPage.unfiled.push(...orphanRoots);
      warnings.push(
        `有 ${unvisitedIds.length} 个节点不在任何时间轴上，已放进「${firstPage.title}」的未归类区`
      );
    }
    let droppedLinks = 0;
    const contentRef = { pages, nodes };
    for (const id of allNodeIds) {
      const node = nodes[id];
      const kept = [];
      for (const link2 of node.links) {
        if (link2.type === "node") {
          if (link2.target === id || !hasOwn(nodes, link2.target)) {
            droppedLinks++;
            continue;
          }
        } else if (link2.type === "axis") {
          if (!findAxis(contentRef, link2.target)) {
            droppedLinks++;
            continue;
          }
        } else if (link2.type === "web") {
          const cleaned = sanitizeWebTarget(link2.target);
          if (!cleaned) {
            droppedLinks++;
            continue;
          }
          kept.push({ ...link2, target: cleaned });
          continue;
        }
        kept.push(link2);
      }
      node.links = kept;
    }
    if (droppedLinks > 0) {
      warnings.push(`有 ${droppedLinks} 个链接指向不存在的目标，已丢弃`);
    }
    const rawView = isPlainObject2(raw.viewState) ? raw.viewState : isPlainObject2(raw.settings) ? raw.settings : {};
    const view = viewOrientation(rawView.view);
    const connector = connectorStyle(rawView.connector);
    const theme = nodeThemeId(rawView.theme);
    const rawActivePage = asString(rawView.activePage, "");
    const activePage = pages.some((p) => p.id === rawActivePage) ? rawActivePage : pages[0].id;
    const collapsed = { ...legacyCollapsed };
    if (isPlainObject2(rawView.collapsed)) {
      for (const id of Object.keys(rawView.collapsed)) {
        if (rawView.collapsed[id] === true && hasOwn(nodes, id) && nodes[id].children.length > 0) {
          setOwn(collapsed, id, true);
        }
      }
    }
    for (const id of Object.keys(collapsed)) {
      if (!hasOwn(nodes, id) || nodes[id].children.length === 0) {
        delete collapsed[id];
      }
    }
    const favoriteAxes = [];
    if (Array.isArray(rawView.favoriteAxes)) {
      const seenFav = /* @__PURE__ */ new Set();
      for (const id of rawView.favoriteAxes) {
        if (typeof id === "string" && id && !seenFav.has(id) && findAxis(contentRef, id)) {
          seenFav.add(id);
          favoriteAxes.push(id);
        }
      }
    }
    const viewState = {
      view,
      activePage,
      connector,
      collapsed,
      theme,
      favoriteAxes
    };
    return {
      project: {
        format: FORMAT,
        version: VERSION,
        meta,
        viewState,
        assets,
        pages,
        nodes,
        globalUnfiled,
        globalUnfiledPos
      },
      warnings
    };
  }

  // src/core/ops/links-assets.ts
  function linkIsValid(content, link2, ownerNodeId) {
    if (!link2 || typeof link2 !== "object") return false;
    const type = link2.type;
    if (!LINK_TYPES.includes(type)) return false;
    const target = typeof link2.target === "string" ? link2.target.trim() : "";
    if (!target) return false;
    if (type === "node") {
      if (ownerNodeId && target === ownerNodeId) return false;
      return hasOwn(content.nodes, target);
    }
    if (type === "axis") {
      return findAxis(content, target) !== null;
    }
    if (type === "web") {
      return sanitizeWebTarget(target) !== null;
    }
    return true;
  }
  function pruneLinksInDraft(draft, removedNodeIds, removedAxisIds) {
    const deadNodes = removedNodeIds instanceof Set ? removedNodeIds : new Set(removedNodeIds ?? []);
    const deadAxes = removedAxisIds instanceof Set ? removedAxisIds : new Set(removedAxisIds ?? []);
    let removedCount = 0;
    for (const id of Object.keys(draft.nodes)) {
      const node = draft.nodes[id];
      if (!node || node.links.length === 0) continue;
      const before = node.links.length;
      node.links = node.links.filter((link2) => {
        if (link2.type === "node") {
          if (link2.target === id || deadNodes.has(link2.target) || !hasOwn(draft.nodes, link2.target)) {
            return false;
          }
        } else if (link2.type === "axis") {
          if (deadAxes.has(link2.target) || !findAxis(draft, link2.target)) {
            return false;
          }
        }
        return true;
      });
      removedCount += before - node.links.length;
    }
    return removedCount;
  }
  function describeLink(content, link2) {
    if (link2.type === "web") {
      return link2.target.replace(/^https?:\/\//i, "").replace(/\/$/, "");
    }
    if (link2.type === "file") {
      const parts = link2.target.split(/[\\/]/).filter(Boolean);
      return parts[parts.length - 1] || link2.target;
    }
    if (link2.type === "node") {
      const node = findNode(content, link2.target);
      return node ? node.title || "未命名节点" : "已失效的节点";
    }
    if (link2.type === "axis") {
      const found = findAxis(content, link2.target);
      return found ? found.axis.title || "未命名时间轴" : "已失效的时间轴";
    }
    return link2.target;
  }
  function nodePath(content, nodeId) {
    const names = [];
    let guard = 0;
    let current2 = nodeId;
    while (current2 && guard++ < 200) {
      const node = findNode(content, current2);
      if (!node) break;
      names.unshift(node.title || "未命名节点");
      const loc = locateNode(content, current2);
      current2 = loc ? loc.parentId : null;
    }
    return names.join(" › ");
  }
  function prepareAddAsset(content, info, nodeId) {
    const id = info.id || uid("as");
    const overSize = (info.size || 0) > MAX_EMBED_BYTES;
    const alreadyExists = hasOwn(content.assets, id);
    if (alreadyExists) {
      const node = nodeId ? findNode(content, nodeId) : null;
      const alreadyLinked = node ? node.media.some((m) => m.asset === id) : true;
      return {
        id,
        overSize,
        reused: true,
        changed: Boolean(node && !alreadyLinked),
        label: "引用已有素材"
      };
    }
    const mime = typeof info.mime === "string" && info.mime ? info.mime : guessMime(info.name);
    const label = /^image\//.test(mime) ? "添加图片" : "添加媒体";
    return {
      id,
      overSize,
      reused: false,
      changed: true,
      label
    };
  }
  function applyAddAsset(draft, info, preparedId, nodeId) {
    if (!hasOwn(draft.assets, preparedId)) {
      const name = info.name || preparedId;
      const mime = typeof info.mime === "string" && info.mime ? info.mime : guessMime(name);
      const mode = info.mode === "path" ? "path" : "embed";
      const path = info.path || "";
      const file = mode === "path" ? "" : `assets/${preparedId}.${ext(name) || "bin"}`;
      const asset = { name, mime, mode, path, file };
      setOwn(draft.assets, preparedId, asset);
    }
    if (nodeId && hasOwn(draft.nodes, nodeId)) {
      const node = draft.nodes[nodeId];
      if (!node.media.some((m) => m.asset === preparedId)) {
        node.media.push({ asset: preparedId, caption: "" });
      }
    }
  }
  function applyRemoveMedia(draft, nodeId, index) {
    const node = findNode(draft, nodeId);
    if (!node || index < 0 || index >= node.media.length) return false;
    const removed = node.media.splice(index, 1)[0];
    if (removed && assetUsage(draft, removed.asset) === 0) {
      delete draft.assets[removed.asset];
    }
    return true;
  }
  function applyEmbedPathAssets(draft, ids) {
    let count = 0;
    for (const id of ids) {
      if (!hasOwn(draft.assets, id)) continue;
      const asset = draft.assets[id];
      if (asset.mode !== "path") continue;
      asset.mode = "embed";
      asset.file = `assets/${id}.${ext(asset.name) || "bin"}`;
      count++;
    }
    return count;
  }

  // src/core/ops/nodes.ts
  function insertNodeToAxisDraft(draft, axisId, nodeId) {
    const found = findAxis(draft, axisId);
    if (!found) return false;
    const node = createEmptyNode(nodeId);
    setOwn(draft.nodes, nodeId, node);
    found.axis.nodes.push(nodeId);
    return true;
  }
  function insertChildDraft(draft, parentId, nodeId) {
    const parent = findNode(draft, parentId);
    if (!parent) return false;
    const node = createEmptyNode(nodeId);
    setOwn(draft.nodes, nodeId, node);
    parent.children.push(nodeId);
    return true;
  }
  function insertSiblingDraft(draft, refId, nodeId, before) {
    const loc = locateNode(draft, refId);
    if (!loc) return { ok: false, parentId: null };
    const node = createEmptyNode(nodeId);
    setOwn(draft.nodes, nodeId, node);
    const insertAt = before ? loc.index : loc.index + 1;
    loc.list.splice(insertAt, 0, nodeId);
    return { ok: true, parentId: loc.parentId };
  }
  function insertUnfiledDraft(draft, pageId, nodeId) {
    const page = findPage(draft, pageId);
    if (!page) return false;
    const node = createEmptyNode(nodeId);
    setOwn(draft.nodes, nodeId, node);
    page.unfiled.push(nodeId);
    return true;
  }
  function computeDeletePlan(content, ids) {
    const tops = topmost(content, ids);
    if (tops.length === 0) return { tops: [], removed: [] };
    const removed = [];
    const seen = /* @__PURE__ */ new Set();
    for (const top of tops) {
      for (const id of subtreeIds(content, top)) {
        if (!seen.has(id)) {
          seen.add(id);
          removed.push(id);
        }
      }
    }
    return { tops, removed };
  }
  function applyDeleteNodesDraft(draft, tops, removed) {
    for (const top of tops) {
      const loc = locateNode(draft, top);
      if (loc) {
        loc.list.splice(loc.index, 1);
      }
    }
    const removedSet = new Set(removed);
    for (const id of removed) {
      delete draft.nodes[id];
    }
    pruneLinksInDraft(draft, removedSet, null);
  }
  function computeMovePlan(content, ids, containerId, index) {
    const tops = topmost(content, ids);
    if (tops.length === 0) return null;
    const target = containerList(content, containerId);
    if (!target || !canContain(content, containerId, tops)) return null;
    const orderMap = buildDocOrderMap(content);
    const sortedTops = [...tops].sort(
      (a, b) => (orderMap.get(a) ?? Number.MAX_SAFE_INTEGER) - (orderMap.get(b) ?? Number.MAX_SAFE_INTEGER)
    );
    const rawTo = Math.max(0, Math.min(index, target.length));
    let to = rawTo;
    const topSet = new Set(sortedTops);
    for (const id of sortedTops) {
      const at = target.indexOf(id);
      if (at >= 0 && at < rawTo) {
        to--;
      }
    }
    const remaining = target.filter((id) => !topSet.has(id));
    const clampedTo = Math.max(0, Math.min(to, remaining.length));
    const finalList = [
      ...remaining.slice(0, clampedTo),
      ...sortedTops,
      ...remaining.slice(clampedTo)
    ];
    if (finalList.length === target.length && finalList.every((id, idx) => id === target[idx])) {
      return null;
    }
    return { tops: sortedTops, finalList };
  }
  function applyMoveNodesDraft(draft, tops, containerId, finalList) {
    const topSet = new Set(tops);
    for (const id of tops) {
      const loc = locateNode(draft, id);
      if (!loc) {
        throw new Error(`找不到待移动的节点「${id}」`);
      }
      loc.list.splice(loc.index, 1);
    }
    const target = containerList(draft, containerId);
    if (!target) return;
    target.splice(0, target.length, ...finalList.filter((id) => hasOwn(draft.nodes, id) || topSet.has(id)));
  }

  // src/core/ops/pages-axes.ts
  function createPageRecord(content, title, pageId = uid("pg")) {
    return {
      id: pageId,
      title: title && title.trim() ? title : nextPageTitle(content),
      axes: [{ id: uid("ax"), title: "主时间轴", nodes: [] }],
      unfiled: []
    };
  }
  function computeDeletePagePlan(content, pageId) {
    if (content.pages.length <= 1) return null;
    const index = content.pages.findIndex((p) => p.id === pageId);
    if (index < 0) return null;
    const page = content.pages[index];
    const removedAxes = page.axes.map((a) => a.id);
    const removedNodes = [];
    const seen = /* @__PURE__ */ new Set();
    const collect = (roots) => {
      for (const rootId of roots) {
        for (const id of subtreeIds(content, rootId)) {
          if (!seen.has(id)) {
            seen.add(id);
            removedNodes.push(id);
          }
        }
      }
    };
    for (const ax of page.axes) {
      collect(ax.nodes);
    }
    collect(page.unfiled);
    return { index, removedNodes, removedAxes };
  }
  function applyDeletePageDraft(draft, index, removedNodes, removedAxes) {
    draft.pages.splice(index, 1);
    for (const id of removedNodes) {
      delete draft.nodes[id];
    }
    pruneLinksInDraft(draft, removedNodes, removedAxes);
  }
  function computeDeleteAxisPlan(content, axisId) {
    const found = findAxis(content, axisId);
    if (!found || found.page.axes.length <= 1) return null;
    const removedNodes = [];
    const seen = /* @__PURE__ */ new Set();
    for (const rootId of found.axis.nodes) {
      for (const id of subtreeIds(content, rootId)) {
        if (!seen.has(id)) {
          seen.add(id);
          removedNodes.push(id);
        }
      }
    }
    return {
      pageId: found.page.id,
      axisIndex: found.index,
      removedNodes
    };
  }
  function applyDeleteAxisDraft(draft, pageId, axisIndex, axisId, removedNodes) {
    const page = findPage(draft, pageId);
    if (!page) return;
    page.axes.splice(axisIndex, 1);
    for (const id of removedNodes) {
      delete draft.nodes[id];
    }
    pruneLinksInDraft(draft, removedNodes, [axisId]);
  }

  // src/core/ops/clipboard.ts
  function cloneNode(node) {
    return {
      id: node.id,
      title: node.title,
      body: node.body,
      time: node.time,
      color: node.color,
      media: node.media.map((m) => ({ asset: m.asset, caption: m.caption })),
      links: node.links.map((l) => ({ type: l.type, target: l.target, label: l.label })),
      children: [...node.children]
    };
  }
  function cloneAsset(asset) {
    return {
      name: asset.name,
      mime: asset.mime,
      mode: asset.mode,
      path: asset.path,
      file: asset.file
    };
  }
  function extractClipboardData(content, ids) {
    const tops = topmost(content, ids);
    if (tops.length === 0) return null;
    const orderMap = buildDocOrderMap(content);
    const roots = [...tops].sort(
      (a, b) => (orderMap.get(a) ?? Number.MAX_SAFE_INTEGER) - (orderMap.get(b) ?? Number.MAX_SAFE_INTEGER)
    );
    const nodes = {};
    const assets = {};
    for (const rootId of roots) {
      for (const id of subtreeIds(content, rootId)) {
        const node = findNode(content, id);
        if (!node) continue;
        setOwn(nodes, id, cloneNode(node));
        for (const m of node.media) {
          if (hasOwn(content.assets, m.asset) && !hasOwn(assets, m.asset)) {
            setOwn(assets, m.asset, cloneAsset(content.assets[m.asset]));
          }
        }
      }
    }
    return { roots, nodes, assets };
  }
  function instantiateClipboard(content, clip) {
    const idMap = /* @__PURE__ */ new Map();
    for (const oldId of Object.keys(clip.nodes)) {
      idMap.set(oldId, uid("nd"));
    }
    const newNodes = {};
    for (const oldId of Object.keys(clip.nodes)) {
      const src = clip.nodes[oldId];
      const newId = idMap.get(oldId);
      const mappedChildren = src.children.map((cid) => idMap.get(cid)).filter((cid) => Boolean(cid));
      const mappedLinks = src.links.map((l) => {
        if (l.type === "node" && idMap.has(l.target)) {
          return { type: l.type, target: idMap.get(l.target), label: l.label };
        }
        return { type: l.type, target: l.target, label: l.label };
      });
      setOwn(newNodes, newId, {
        id: newId,
        title: src.title,
        body: src.body,
        time: src.time,
        color: src.color,
        media: src.media.map((m) => ({ asset: m.asset, caption: m.caption })),
        links: mappedLinks,
        children: mappedChildren
      });
    }
    const restoredAssets = {};
    for (const assetId of Object.keys(clip.assets)) {
      if (!hasOwn(content.assets, assetId)) {
        setOwn(restoredAssets, assetId, cloneAsset(clip.assets[assetId]));
      }
    }
    const newRoots = clip.roots.map((rid) => idMap.get(rid)).filter((rid) => Boolean(rid));
    return { newRoots, newNodes, restoredAssets };
  }
  function applyPasteToDraft(draft, activePageId, clip, target) {
    if (!clip.roots.length) return null;
    let list2 = null;
    let insertAt = 0;
    let targetParentNodeId = null;
    if (target.nodeId && hasOwn(draft.nodes, target.nodeId)) {
      if (target.asChild) {
        const parent = draft.nodes[target.nodeId];
        list2 = parent.children;
        insertAt = list2.length;
        targetParentNodeId = parent.id;
      } else {
        const loc = locateNode(draft, target.nodeId);
        if (loc) {
          list2 = loc.list;
          insertAt = loc.index + 1;
          targetParentNodeId = loc.parentId;
        }
      }
    } else if (target.axisId) {
      const found = findAxis(draft, target.axisId);
      if (found) {
        list2 = found.axis.nodes;
        insertAt = list2.length;
      }
    } else {
      const page = findPage(draft, target.pageId || activePageId) ?? draft.pages[0] ?? null;
      const firstAxis = page?.axes[0];
      if (firstAxis) {
        list2 = firstAxis.nodes;
        insertAt = list2.length;
      }
    }
    if (!list2) return null;
    const { newRoots, newNodes, restoredAssets } = instantiateClipboard(draft, clip);
    if (newRoots.length === 0) return null;
    const missingAssets = Object.keys(restoredAssets);
    for (const aid of missingAssets) {
      setOwn(draft.assets, aid, restoredAssets[aid]);
    }
    for (const nid of Object.keys(newNodes)) {
      setOwn(draft.nodes, nid, newNodes[nid]);
    }
    for (const nid of Object.keys(newNodes)) {
      const node = draft.nodes[nid];
      node.links = node.links.filter((l) => linkIsValid(draft, l, nid));
    }
    list2.splice(insertAt, 0, ...newRoots);
    return {
      roots: newRoots,
      missingAssets,
      targetParentNodeId
    };
  }
  function applyDuplicateDraft(draft, ids) {
    const tops = topmost(draft, ids);
    if (tops.length === 0) return [];
    const orderMap = buildDocOrderMap(draft);
    const sortedTops = [...tops].sort(
      (a, b) => (orderMap.get(a) ?? Number.MAX_SAFE_INTEGER) - (orderMap.get(b) ?? Number.MAX_SAFE_INTEGER)
    );
    const clip = extractClipboardData(draft, sortedTops);
    if (!clip) return [];
    const { newRoots, newNodes } = instantiateClipboard(draft, clip);
    if (newRoots.length !== sortedTops.length) return [];
    for (const nid of Object.keys(newNodes)) {
      setOwn(draft.nodes, nid, newNodes[nid]);
    }
    for (const nid of Object.keys(newNodes)) {
      const node = draft.nodes[nid];
      node.links = node.links.filter((l) => linkIsValid(draft, l, nid));
    }
    for (let i = 0; i < sortedTops.length; i++) {
      const origId = sortedTops[i];
      const copyId = newRoots[i];
      const loc = locateNode(draft, origId);
      if (loc) {
        loc.list.splice(loc.index + 1, 0, copyId);
      }
    }
    return newRoots;
  }

  // src/core/store/store.ts
  enablePatches();
  function cloneSelection(sel) {
    return {
      nodeId: sel.nodeId,
      nodeIds: [...sel.nodeIds],
      axisId: sel.axisId
    };
  }
  function extractContent(project) {
    return freeze(
      {
        meta: structuredClone(project.meta),
        assets: structuredClone(project.assets),
        pages: structuredClone(project.pages),
        nodes: structuredClone(project.nodes),
        globalUnfiled: Array.isArray(project.globalUnfiled) ? [...project.globalUnfiled] : [],
        globalUnfiledPos: project.globalUnfiledPos ? structuredClone(project.globalUnfiledPos) : {}
      },
      true
    );
  }
  function cloneViewState(vs) {
    return {
      view: vs.view,
      activePage: vs.activePage,
      connector: vs.connector,
      collapsed: { ...vs.collapsed },
      theme: nodeThemeId(vs.theme),
      favoriteAxes: Array.isArray(vs.favoriteAxes) ? [...vs.favoriteAxes] : []
    };
  }
  function createStore() {
    const initial = emptyProject();
    let content = extractContent(initial);
    let viewState = cloneViewState(initial.viewState);
    let selection = { nodeId: null, nodeIds: [], axisId: null };
    let clipboard = null;
    const undoStack = [];
    const redoStack = [];
    let viewDefaults = {};
    let nextRev = 1;
    let currentRev = 0;
    let savedRev = 0;
    let lastCoalesceKey = null;
    let lastCoalesceTime = 0;
    let lastSavedAt = "";
    let lastSavedKind = "";
    let batchDepth = 0;
    let batchLabel = "";
    let batchPatches = [];
    let batchInversePatches = [];
    let batchBeforeRev = 0;
    let batchBeforeSelection = null;
    const listeners = /* @__PURE__ */ new Set();
    function getProject() {
      return {
        format: FORMAT,
        version: VERSION,
        meta: content.meta,
        viewState,
        assets: content.assets,
        pages: content.pages,
        nodes: content.nodes,
        globalUnfiled: content.globalUnfiled ?? [],
        globalUnfiledPos: content.globalUnfiledPos ?? {}
      };
    }
    function isDirty() {
      return currentRev !== savedRev;
    }
    function sanitizeViewAndSelection() {
      if (!content.pages.some((p) => p.id === viewState.activePage)) {
        viewState.activePage = content.pages[0]?.id ?? "";
      }
      for (const id of Object.keys(viewState.collapsed)) {
        if (!hasOwn(content.nodes, id) || content.nodes[id].children.length === 0) {
          delete viewState.collapsed[id];
        }
      }
      selection.nodeIds = selection.nodeIds.filter((id) => hasOwn(content.nodes, id));
      if (selection.nodeId && !hasOwn(content.nodes, selection.nodeId)) {
        selection.nodeId = selection.nodeIds[0] ?? null;
      }
      if (selection.nodeId && !selection.nodeIds.includes(selection.nodeId)) {
        selection.nodeIds = [selection.nodeId];
      }
      if (selection.axisId && !findAxis(content, selection.axisId)) {
        selection.axisId = null;
      }
      const nextFav = [];
      const seenFav = /* @__PURE__ */ new Set();
      if (Array.isArray(viewState.favoriteAxes)) {
        for (const id of viewState.favoriteAxes) {
          if (typeof id === "string" && !seenFav.has(id) && findAxis(content, id)) {
            seenFav.add(id);
            nextFav.push(id);
          }
        }
      }
      viewState.favoriteAxes = nextFav;
    }
    function emit(partial) {
      const payload = {
        label: partial.label ?? "",
        origin: partial.origin ?? "action",
        nodeId: partial.nodeId ?? null,
        field: partial.field ?? null,
        transient: partial.transient === true,
        canUndo: undoStack.length > 0,
        canRedo: redoStack.length > 0,
        dirty: isDirty(),
        undoLabel: undoStack.length > 0 ? undoStack[undoStack.length - 1]?.label ?? "" : "",
        redoLabel: redoStack.length > 0 ? redoStack[redoStack.length - 1]?.label ?? "" : ""
      };
      for (const fn of listeners) {
        try {
          fn(payload);
        } catch (err) {
          console.error(err);
        }
      }
    }
    function pushUndoEntry(entry) {
      undoStack.push(entry);
      while (undoStack.length > UNDO_LIMIT) {
        const oldest = undoStack[0];
        if (oldest.beforeRev === savedRev && undoStack.length >= 2) {
          const second = undoStack[1];
          const merged = {
            label: second.label,
            patches: [...oldest.patches, ...second.patches],
            inversePatches: [...second.inversePatches, ...oldest.inversePatches],
            beforeRev: oldest.beforeRev,
            afterRev: second.afterRev,
            beforeSelection: oldest.beforeSelection,
            afterSelection: second.afterSelection
          };
          undoStack.splice(0, 2, merged);
        } else {
          undoStack.shift();
        }
      }
    }
    function commit(label, mutate, opts) {
      const beforeSel = cloneSelection(selection);
      const beforeRev = currentRev;
      const [nextContent, patches, inversePatches] = produceWithPatches(content, (draft) => {
        mutate(draft);
      });
      if (patches.length === 0) {
        return false;
      }
      const nowIso3 = (/* @__PURE__ */ new Date()).toISOString();
      const [withTimestamp, tsPatches, tsInverse] = produceWithPatches(nextContent, (draft) => {
        draft.meta.updatedAt = nowIso3;
      });
      const fullPatches = [...patches, ...tsPatches];
      const fullInverse = [...tsInverse, ...inversePatches];
      content = withTimestamp;
      currentRev = nextRev++;
      sanitizeViewAndSelection();
      if (batchDepth > 0) {
        if (!batchLabel) batchLabel = label;
        batchPatches.push(...fullPatches);
        batchInversePatches = [...fullInverse, ...batchInversePatches];
        return true;
      }
      const now = Date.now();
      const effectiveOrigin = opts?.origin ?? "action";
      const coalesce = opts?.coalesce ? `${effectiveOrigin}:${opts.coalesce}` : null;
      const canMerge = coalesce !== null && coalesce === lastCoalesceKey && now - lastCoalesceTime < COALESCE_MS && undoStack.length > 0;
      if (canMerge) {
        const top = undoStack[undoStack.length - 1];
        top.patches.push(...fullPatches);
        top.inversePatches = [...fullInverse, ...top.inversePatches];
        top.afterRev = currentRev;
        top.afterSelection = cloneSelection(selection);
      } else {
        pushUndoEntry({
          label,
          patches: fullPatches,
          inversePatches: fullInverse,
          beforeRev,
          afterRev: currentRev,
          beforeSelection: beforeSel,
          afterSelection: cloneSelection(selection)
        });
      }
      lastCoalesceKey = coalesce;
      lastCoalesceTime = now;
      redoStack.length = 0;
      emit({
        label,
        origin: opts?.origin ?? "action",
        nodeId: opts?.nodeId ?? null,
        field: opts?.field ?? null,
        transient: false
      });
      return true;
    }
    function batch(label, fn) {
      if (batchDepth === 0) {
        batchLabel = label || "批量修改";
        batchPatches = [];
        batchInversePatches = [];
        batchBeforeRev = currentRev;
        batchBeforeSelection = cloneSelection(selection);
        lastCoalesceKey = null;
      }
      batchDepth++;
      try {
        return fn();
      } finally {
        batchDepth--;
        if (batchDepth === 0) {
          const finalLabel = batchLabel || "批量修改";
          if (batchPatches.length > 0 && batchBeforeSelection) {
            pushUndoEntry({
              label: finalLabel,
              patches: batchPatches,
              inversePatches: batchInversePatches,
              beforeRev: batchBeforeRev,
              afterRev: currentRev,
              beforeSelection: batchBeforeSelection,
              afterSelection: cloneSelection(selection)
            });
            redoStack.length = 0;
            lastCoalesceKey = null;
            emit({ label: finalLabel, origin: "action", transient: false });
          }
          batchPatches = [];
          batchInversePatches = [];
          batchBeforeSelection = null;
          batchLabel = "";
        }
      }
    }
    function emitFocusNodeAsync(nodeId) {
      setTimeout(() => {
        bus.emit("focus-node", { nodeId });
      }, 0);
    }
    function selectSingleNodeInternal(nodeId) {
      selection = { nodeId, nodeIds: [nodeId], axisId: null };
    }
    function expandNodeInView(nodeId) {
      if (nodeId && viewState.collapsed[nodeId]) {
        delete viewState.collapsed[nodeId];
      }
    }
    function addNodeToAxis(axisId) {
      if (!findAxis(content, axisId)) return null;
      const nodeId = uid("nd");
      commit("新增节点", (draft) => {
        insertNodeToAxisDraft(draft, axisId, nodeId);
        selectSingleNodeInternal(nodeId);
      });
      emitFocusNodeAsync(nodeId);
      return nodeId;
    }
    function addChild(parentId) {
      if (!findNode(content, parentId)) return null;
      const nodeId = uid("nd");
      expandNodeInView(parentId);
      commit("新增子节点", (draft) => {
        insertChildDraft(draft, parentId, nodeId);
        selectSingleNodeInternal(nodeId);
      });
      emitFocusNodeAsync(nodeId);
      return nodeId;
    }
    function addSibling(refId) {
      const loc = locateNode(content, refId);
      if (!loc) return null;
      const nodeId = uid("nd");
      expandNodeInView(loc.parentId);
      commit("新增节点", (draft) => {
        insertSiblingDraft(draft, refId, nodeId, false);
        selectSingleNodeInternal(nodeId);
      });
      emitFocusNodeAsync(nodeId);
      return nodeId;
    }
    function addSiblingBefore(refId) {
      const loc = locateNode(content, refId);
      if (!loc) return null;
      const nodeId = uid("nd");
      expandNodeInView(loc.parentId);
      commit("新增节点", (draft) => {
        insertSiblingDraft(draft, refId, nodeId, true);
        selectSingleNodeInternal(nodeId);
      });
      emitFocusNodeAsync(nodeId);
      return nodeId;
    }
    function cleanupPosMaps(draft, removedIds) {
      const dead = new Set(removedIds);
      for (const p of draft.pages) {
        if (!p.unfiledPos) continue;
        for (const id of Object.keys(p.unfiledPos)) {
          if (dead.has(id) || !p.unfiled.includes(id)) {
            delete p.unfiledPos[id];
          }
        }
      }
      if (draft.globalUnfiledPos) {
        const gList = draft.globalUnfiled ?? [];
        for (const id of Object.keys(draft.globalUnfiledPos)) {
          if (dead.has(id) || !gList.includes(id)) {
            delete draft.globalUnfiledPos[id];
          }
        }
      }
    }
    function addUnfiled(pageId, pos) {
      const targetPageId = pageId || activePage().id;
      if (!findPage(content, targetPageId)) return null;
      const nodeId = uid("nd");
      commit(
        "新增游离节点",
        (draft) => {
          insertUnfiledDraft(draft, targetPageId, nodeId);
          if (pos) {
            const page = findPage(draft, targetPageId);
            if (page) {
              if (!page.unfiledPos) page.unfiledPos = {};
              setOwn(page.unfiledPos, nodeId, {
                x: Math.max(0, Math.round(pos.x)),
                y: Math.max(0, Math.round(pos.y))
              });
            }
          }
          selectSingleNodeInternal(nodeId);
        },
        { nodeId }
      );
      emitFocusNodeAsync(nodeId);
      return nodeId;
    }
    function addGlobalUnfiled(pos) {
      const nodeId = uid("nd");
      commit(
        "新增全局游离节点",
        (draft) => {
          if (!draft.globalUnfiled) draft.globalUnfiled = [];
          setOwn(draft.nodes, nodeId, {
            id: nodeId,
            title: "",
            body: "",
            time: "",
            color: "",
            media: [],
            links: [],
            children: []
          });
          draft.globalUnfiled.push(nodeId);
          if (pos) {
            if (!draft.globalUnfiledPos) draft.globalUnfiledPos = {};
            setOwn(draft.globalUnfiledPos, nodeId, {
              x: Math.max(0, Math.round(pos.x)),
              y: Math.max(0, Math.round(pos.y))
            });
          }
          selectSingleNodeInternal(nodeId);
        },
        { nodeId }
      );
      emitFocusNodeAsync(nodeId);
      return nodeId;
    }
    function setUnfiledPositions(targetContainerId, positions) {
      const keys = Object.keys(positions);
      if (keys.length === 0) return false;
      return commit("调整游离节点位置", (draft) => {
        if (targetContainerId === GLOBAL_UNFILED_ID) {
          if (!draft.globalUnfiledPos) draft.globalUnfiledPos = {};
          const allowed = new Set(draft.globalUnfiled ?? []);
          for (const id of keys) {
            if (!hasOwn(positions, id) || !allowed.has(id)) continue;
            const p = positions[id];
            setOwn(draft.globalUnfiledPos, id, {
              x: Math.max(0, Math.round(p.x)),
              y: Math.max(0, Math.round(p.y))
            });
          }
          return;
        }
        if (targetContainerId.startsWith("unfiled:")) {
          const pageId = targetContainerId.slice("unfiled:".length);
          const page = findPage(draft, pageId);
          if (!page) return;
          if (!page.unfiledPos) page.unfiledPos = {};
          const allowed = new Set(page.unfiled);
          for (const id of keys) {
            if (!hasOwn(positions, id) || !allowed.has(id)) continue;
            const p = positions[id];
            setOwn(page.unfiledPos, id, {
              x: Math.max(0, Math.round(p.x)),
              y: Math.max(0, Math.round(p.y))
            });
          }
        }
      });
    }
    function deleteNodes(ids) {
      const { tops, removed } = computeDeletePlan(content, ids);
      if (tops.length === 0) return 0;
      const label = tops.length === 1 ? "删除节点" : `删除 ${tops.length} 个节点`;
      const removedSet = new Set(removed);
      commit(label, (draft) => {
        applyDeleteNodesDraft(draft, tops, removed);
        cleanupPosMaps(draft, removed);
        const remainingSel = selection.nodeIds.filter((id) => !removedSet.has(id));
        selection = {
          nodeId: remainingSel[0] ?? null,
          nodeIds: remainingSel,
          axisId: null
        };
      });
      return removed.length;
    }
    function deleteNode(nodeId) {
      return deleteNodes([nodeId]) > 0;
    }
    function moveNodes(ids, containerId, index, dropPos) {
      const plan = computeMovePlan(content, ids, containerId, index);
      if (!plan) return false;
      if (hasOwn(content.nodes, containerId)) {
        expandNodeInView(containerId);
      }
      commit("移动节点", (draft) => {
        applyMoveNodesDraft(draft, plan.tops, containerId, plan.finalList);
        if (dropPos && plan.tops.length > 0) {
          if (containerId === GLOBAL_UNFILED_ID) {
            if (!draft.globalUnfiledPos) draft.globalUnfiledPos = {};
            plan.tops.forEach((id, idx) => {
              setOwn(draft.globalUnfiledPos, id, {
                x: Math.max(0, Math.round(dropPos.x + idx * 24)),
                y: Math.max(0, Math.round(dropPos.y + idx * 24))
              });
            });
          } else if (containerId.startsWith("unfiled:")) {
            const pageId = containerId.slice("unfiled:".length);
            const page = findPage(draft, pageId);
            if (page) {
              if (!page.unfiledPos) page.unfiledPos = {};
              plan.tops.forEach((id, idx) => {
                setOwn(page.unfiledPos, id, {
                  x: Math.max(0, Math.round(dropPos.x + idx * 24)),
                  y: Math.max(0, Math.round(dropPos.y + idx * 24))
                });
              });
            }
          }
        }
        cleanupPosMaps(draft, []);
        selection = {
          nodeId: plan.tops[0] ?? null,
          nodeIds: [...plan.tops],
          axisId: null
        };
      });
      return true;
    }
    function moveNode(nodeId, containerId, index, dropPos) {
      return moveNodes([nodeId], containerId, index, dropPos);
    }
    const FIELD_LABELS2 = {
      title: "修改标题",
      body: "修改正文",
      time: "修改时刻",
      color: "修改标记色"
    };
    function setField(nodeId, key, value, origin = "panel") {
      const node = findNode(content, nodeId);
      if (!node || node[key] === value) return false;
      const label = FIELD_LABELS2[key] || "修改节点";
      return commit(
        label,
        (draft) => {
          const target = draft.nodes[nodeId];
          if (target) target[key] = value;
        },
        {
          coalesce: `${key}:${nodeId}`,
          origin,
          nodeId,
          field: key
        }
      );
    }
    function setColorForNodes(ids, color) {
      const targets = ids.filter((id) => {
        const n = findNode(content, id);
        return Boolean(n && n.color !== color);
      });
      if (targets.length === 0) return 0;
      commit(`修改 ${targets.length} 个节点的标记色`, (draft) => {
        for (const id of targets) {
          const n = draft.nodes[id];
          if (n) n.color = color;
        }
      });
      return targets.length;
    }
    function addAsset(info, nodeId) {
      const prep = prepareAddAsset(content, info, nodeId);
      if (prep.changed) {
        commit(prep.label, (draft) => {
          applyAddAsset(draft, info, prep.id, nodeId);
        });
      }
      return {
        id: prep.id,
        overSize: prep.overSize,
        reused: prep.reused,
        changed: prep.changed
      };
    }
    function removeMedia(nodeId, index) {
      const node = findNode(content, nodeId);
      if (!node || index < 0 || index >= node.media.length) return false;
      return commit("移除媒体", (draft) => {
        applyRemoveMedia(draft, nodeId, index);
      });
    }
    function setMediaCaption(nodeId, index, caption, origin = "panel") {
      const node = findNode(content, nodeId);
      const item = node?.media[index];
      if (!item || item.caption === caption) return false;
      return commit(
        "修改媒体说明",
        (draft) => {
          const target = draft.nodes[nodeId]?.media[index];
          if (target) target.caption = caption;
        },
        {
          coalesce: `caption:${nodeId}:${index}`,
          origin,
          nodeId,
          field: `media:${index}`
        }
      );
    }
    function embedPathAssets(ids) {
      const valid = ids.filter((id) => hasOwn(content.assets, id) && content.assets[id].mode === "path");
      if (valid.length === 0) return 0;
      commit("把路径素材嵌入项目", (draft) => {
        applyEmbedPathAssets(draft, valid);
      });
      return valid.length;
    }
    function addLink(nodeId, link2) {
      if (!findNode(content, nodeId)) return false;
      let target = String(link2.target || "").trim();
      if (link2.type === "web") {
        const cleaned = sanitizeWebTarget(target);
        if (!cleaned) return false;
        target = cleaned;
      }
      const clean = {
        type: link2.type,
        target,
        label: String(link2.label || "")
      };
      if (!linkIsValid(content, clean, nodeId)) return false;
      return commit("添加链接", (draft) => {
        draft.nodes[nodeId]?.links.push(clean);
      });
    }
    function setLink(nodeId, index, link2, origin = "panel") {
      const node = findNode(content, nodeId);
      const existing = node?.links[index];
      if (!node || !existing) return false;
      let target = String(link2.target || "").trim();
      if (link2.type === "web") {
        const cleaned = sanitizeWebTarget(target);
        if (!cleaned) return false;
        target = cleaned;
      }
      const clean = {
        type: link2.type,
        target,
        label: String(link2.label || "")
      };
      if (!linkIsValid(content, clean, nodeId)) return false;
      if (existing.type === clean.type && existing.target === clean.target && existing.label === clean.label) {
        return false;
      }
      return commit(
        "修改链接",
        (draft) => {
          const targetNode = draft.nodes[nodeId];
          if (targetNode && targetNode.links[index]) {
            targetNode.links[index] = clean;
          }
        },
        {
          coalesce: `link:${nodeId}:${index}`,
          origin,
          nodeId
        }
      );
    }
    function removeLink(nodeId, index) {
      const node = findNode(content, nodeId);
      if (!node || index < 0 || index >= node.links.length) return false;
      return commit("移除链接", (draft) => {
        draft.nodes[nodeId]?.links.splice(index, 1);
      });
    }
    function activePage() {
      return findPage(content, viewState.activePage) ?? content.pages[0];
    }
    function addPage(title) {
      const newPage = createPageRecord(content, title);
      commit("新增页面", (draft) => {
        draft.pages.push(newPage);
        viewState.activePage = newPage.id;
        selection = { nodeId: null, nodeIds: [], axisId: null };
      });
      return newPage.id;
    }
    function deletePage(pageId) {
      const plan = computeDeletePagePlan(content, pageId);
      if (!plan) return false;
      const wasActive = viewState.activePage === pageId;
      commit("删除页面", (draft) => {
        applyDeletePageDraft(draft, plan.index, plan.removedNodes, plan.removedAxes);
        if (wasActive) {
          const nextIdx = Math.min(plan.index, draft.pages.length - 1);
          viewState.activePage = draft.pages[nextIdx]?.id ?? "";
        }
        selection = { nodeId: null, nodeIds: [], axisId: null };
      });
      return true;
    }
    function setPageTitle(pageId, title, origin = "panel") {
      const page = findPage(content, pageId);
      if (!page || page.title === title) return false;
      return commit(
        "修改页面名称",
        (draft) => {
          const p = findPage(draft, pageId);
          if (p) p.title = title;
        },
        { coalesce: `pagetitle:${pageId}`, origin }
      );
    }
    function addAxis(pageId, title) {
      const targetPage = findPage(content, pageId || activePage().id);
      if (!targetPage) return null;
      const axisId = uid("ax");
      const axisTitle = title && title.trim() ? title : `时间轴 ${targetPage.axes.length + 1}`;
      commit("新增时间轴", (draft) => {
        const p = findPage(draft, targetPage.id);
        p?.axes.push({ id: axisId, title: axisTitle, nodes: [] });
      });
      return axisId;
    }
    function deleteAxis(axisId) {
      const plan = computeDeleteAxisPlan(content, axisId);
      if (!plan) return false;
      commit("删除时间轴", (draft) => {
        applyDeleteAxisDraft(draft, plan.pageId, plan.axisIndex, axisId, plan.removedNodes);
        if (selection.axisId === axisId) {
          selection.axisId = null;
        }
      });
      return true;
    }
    function setAxisTitle(axisId, title, origin = "panel") {
      const found = findAxis(content, axisId);
      if (!found || found.axis.title === title) return false;
      return commit(
        "修改时间轴名称",
        (draft) => {
          const f = findAxis(draft, axisId);
          if (f) f.axis.title = title;
        },
        { coalesce: `axistitle:${axisId}`, origin }
      );
    }
    function moveAxis(axisId, index) {
      const found = findAxis(content, axisId);
      if (!found) return false;
      const to = Math.max(0, Math.min(index, found.page.axes.length - 1));
      if (to === found.index) return false;
      return commit("调整时间轴顺序", (draft) => {
        const p = findPage(draft, found.page.id);
        if (!p) return;
        const [moved] = p.axes.splice(found.index, 1);
        if (moved) p.axes.splice(to, 0, moved);
      });
    }
    function movePage(pageId, index) {
      const from = content.pages.findIndex((p) => p.id === pageId);
      if (from < 0) return false;
      const to = Math.max(0, Math.min(index, content.pages.length - 1));
      if (to === from) return false;
      return commit("调整页面顺序", (draft) => {
        const [moved] = draft.pages.splice(from, 1);
        if (moved) draft.pages.splice(to, 0, moved);
      });
    }
    function setProjectTitle(title, origin = "panel") {
      if (content.meta.title === title) return false;
      return commit(
        "修改项目名",
        (draft) => {
          draft.meta.title = title;
        },
        { coalesce: "projecttitle", origin }
      );
    }
    function isCollapsed(nodeId) {
      return Boolean(hasOwn(viewState.collapsed, nodeId) && viewState.collapsed[nodeId]);
    }
    function toggleCollapse(nodeId) {
      const node = findNode(content, nodeId);
      if (!node || node.children.length === 0) return false;
      const nextCollapsed = !isCollapsed(nodeId);
      if (nextCollapsed) {
        setOwn(viewState.collapsed, nodeId, true);
      } else {
        delete viewState.collapsed[nodeId];
      }
      emit({
        label: nextCollapsed ? "折叠节点" : "展开节点",
        origin: "view",
        nodeId,
        transient: true
      });
      return true;
    }
    function setActivePage(pageId) {
      if (!findPage(content, pageId) || viewState.activePage === pageId) return false;
      viewState.activePage = pageId;
      selection = { nodeId: null, nodeIds: [], axisId: null };
      emit({ label: "切换页面", origin: "view", transient: true });
      return true;
    }
    function setView(view) {
      if (view !== "vertical" && view !== "horizontal" && view !== "fishbone" || viewState.view === view) {
        return false;
      }
      viewState.view = view;
      const label = view === "horizontal" ? "切换为横向" : view === "fishbone" ? "切换为鱼骨图" : "切换为纵向";
      emit({
        label,
        origin: "view",
        transient: true
      });
      return true;
    }
    function setViewDefaults(defaults) {
      viewDefaults = {
        ...defaults.view !== void 0 ? { view: viewOrientation(defaults.view) } : {},
        ...defaults.connector !== void 0 ? { connector: connectorStyle(defaults.connector) } : {},
        ...defaults.theme !== void 0 ? { theme: nodeThemeId(defaults.theme) } : {}
      };
    }
    function setConnector(style) {
      const normalized = connectorStyle(style);
      if (viewState.connector === normalized) return false;
      viewState.connector = normalized;
      emit({ label: "修改连接线样式", origin: "view", transient: true });
      return true;
    }
    function getTheme() {
      return nodeThemeId(viewState.theme);
    }
    function setTheme(theme) {
      const normalized = nodeThemeId(theme);
      if (getTheme() === normalized && viewState.theme === normalized) return false;
      viewState.theme = normalized;
      emit({ label: "修改节点配色主题", origin: "view", transient: true });
      return true;
    }
    function isFavoriteAxis(axisId) {
      return Boolean(
        Array.isArray(viewState.favoriteAxes) && viewState.favoriteAxes.includes(axisId) && findAxis(content, axisId)
      );
    }
    function toggleFavoriteAxis(axisId) {
      if (!findAxis(content, axisId)) return false;
      const list2 = Array.isArray(viewState.favoriteAxes) ? [...viewState.favoriteAxes] : [];
      const idx = list2.indexOf(axisId);
      let nextState;
      if (idx >= 0) {
        list2.splice(idx, 1);
        nextState = false;
      } else {
        list2.push(axisId);
        nextState = true;
      }
      viewState.favoriteAxes = list2;
      emit({
        label: nextState ? "收藏时间轴" : "取消收藏时间轴",
        origin: "view",
        transient: true
      });
      return nextState;
    }
    function favoriteAxisIds() {
      if (!Array.isArray(viewState.favoriteAxes)) return [];
      return viewState.favoriteAxes.filter((id) => Boolean(findAxis(content, id)));
    }
    function select(nodeId, axisId, opts) {
      if (nodeId && hasOwn(content.nodes, nodeId)) {
        selection.axisId = null;
        if (opts?.additive) {
          const idx = selection.nodeIds.indexOf(nodeId);
          if (idx >= 0) {
            selection.nodeIds.splice(idx, 1);
            selection.nodeId = selection.nodeIds[selection.nodeIds.length - 1] ?? null;
          } else {
            selection.nodeIds.push(nodeId);
            selection.nodeId = nodeId;
          }
        } else if (opts?.range && selection.nodeId && hasOwn(content.nodes, selection.nodeId)) {
          const order = pageOrder(content, activePage().id);
          const a = order.indexOf(selection.nodeId);
          const b = order.indexOf(nodeId);
          if (a >= 0 && b >= 0) {
            const min = Math.min(a, b);
            const max = Math.max(a, b);
            selection.nodeIds = order.slice(min, max + 1);
            selection.nodeId = nodeId;
          } else {
            selectSingleNodeInternal(nodeId);
          }
        } else {
          selectSingleNodeInternal(nodeId);
        }
      } else {
        selection = {
          nodeId: null,
          nodeIds: [],
          axisId: axisId && findAxis(content, axisId) ? axisId : null
        };
      }
      emit({ label: "", origin: "select", transient: true });
    }
    function selectAll() {
      const all = pageOrder(content, activePage().id);
      selection = {
        nodeId: all[0] ?? null,
        nodeIds: all,
        axisId: null
      };
      emit({ label: "", origin: "select", transient: true });
      return [...all];
    }
    function copyNodes(ids) {
      const targets = ids ?? selection.nodeIds;
      const extracted = extractClipboardData(content, targets);
      if (!extracted) return [];
      clipboard = extracted;
      return [...extracted.roots];
    }
    function cutNodes(ids) {
      const targets = ids ?? selection.nodeIds;
      const extracted = extractClipboardData(content, targets);
      if (!extracted) return [];
      clipboard = extracted;
      deleteNodes(extracted.roots);
      return [...extracted.roots];
    }
    function paste(target) {
      if (!clipboard || clipboard.roots.length === 0) return null;
      const clip = clipboard;
      let outcome = null;
      commit("粘贴节点", (draft) => {
        outcome = applyPasteToDraft(draft, activePage().id, clip, target ?? {});
        if (outcome && outcome.roots.length > 0) {
          expandNodeInView(outcome.targetParentNodeId);
          selection = {
            nodeId: outcome.roots[0] ?? null,
            nodeIds: [...outcome.roots],
            axisId: null
          };
        }
      });
      if (outcome && outcome.roots[0]) {
        emitFocusNodeAsync(outcome.roots[0]);
      }
      return outcome;
    }
    function duplicateNodes(ids) {
      const targets = ids ?? selection.nodeIds;
      const tops = topmost(content, targets);
      if (tops.length === 0) return [];
      let created = [];
      commit(`原地复制 ${tops.length} 个节点`, (draft) => {
        created = applyDuplicateDraft(draft, tops);
        if (created.length > 0) {
          selection = {
            nodeId: created[0] ?? null,
            nodeIds: [...created],
            axisId: null
          };
        }
      });
      return created;
    }
    function undo() {
      const entry = undoStack.pop();
      if (!entry) return null;
      content = applyPatches(content, entry.inversePatches);
      currentRev = entry.beforeRev;
      selection = cloneSelection(entry.beforeSelection);
      sanitizeViewAndSelection();
      redoStack.push(entry);
      lastCoalesceKey = null;
      emit({ label: `撤销：${entry.label}`, origin: "undo" });
      return entry.label;
    }
    function redo() {
      const entry = redoStack.pop();
      if (!entry) return null;
      content = applyPatches(content, entry.patches);
      currentRev = entry.afterRev;
      selection = cloneSelection(entry.afterSelection);
      sanitizeViewAndSelection();
      pushUndoEntry(entry);
      lastCoalesceKey = null;
      emit({ label: `重做：${entry.label}`, origin: "redo" });
      return entry.label;
    }
    function serialize(options2) {
      const prune = options2?.prune !== false;
      let exportAssets = content.assets;
      if (prune) {
        exportAssets = {};
        for (const id of Object.keys(content.assets)) {
          if (assetUsage(content, id) > 0) {
            setOwn(exportAssets, id, content.assets[id]);
          }
        }
      }
      const snapshot = {
        format: FORMAT,
        version: VERSION,
        meta: content.meta,
        viewState,
        assets: exportAssets,
        pages: content.pages,
        nodes: content.nodes,
        globalUnfiled: content.globalUnfiled ?? [],
        globalUnfiledPos: content.globalUnfiledPos ?? {}
      };
      return JSON.stringify(snapshot, null, 2);
    }
    function load(rawInput, opts) {
      const parsed = typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;
      const { project, warnings } = normalizeProject(parsed);
      content = extractContent(project);
      viewState = cloneViewState(project.viewState);
      selection = { nodeId: null, nodeIds: [], axisId: null };
      undoStack.length = 0;
      redoStack.length = 0;
      lastCoalesceKey = null;
      currentRev = nextRev++;
      savedRev = opts?.unsaved ? -1 : currentRev;
      lastSavedAt = opts?.savedAt ?? "";
      lastSavedKind = opts?.savedKind === "draft" ? "draft" : opts?.unsaved ? "" : "file";
      sanitizeViewAndSelection();
      emit({ label: "已载入项目", origin: "io" });
      return warnings;
    }
    function reset(overrideDefaults) {
      const fresh = emptyProject(void 0, overrideDefaults ?? viewDefaults);
      content = extractContent(fresh);
      viewState = cloneViewState(fresh.viewState);
      selection = { nodeId: null, nodeIds: [], axisId: null };
      undoStack.length = 0;
      redoStack.length = 0;
      lastCoalesceKey = null;
      currentRev = nextRev++;
      savedRev = currentRev;
      lastSavedAt = "";
      lastSavedKind = "";
      emit({ label: "新建项目", origin: "io" });
    }
    function markSaved(kind = "file", whenIso, savedAtRev) {
      savedRev = typeof savedAtRev === "number" ? savedAtRev : currentRev;
      lastSavedAt = whenIso || (/* @__PURE__ */ new Date()).toISOString();
      lastSavedKind = kind;
      lastCoalesceKey = null;
      emit({ label: "已保存", origin: "io" });
    }
    function markUnsaved() {
      savedRev = -1;
      lastSavedAt = "";
      lastSavedKind = "";
      lastCoalesceKey = null;
      emit({ label: "", origin: "io" });
    }
    function subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    }
    return {
      get project() {
        return getProject();
      },
      get content() {
        return content;
      },
      get viewState() {
        return viewState;
      },
      get selection() {
        return selection;
      },
      get clipboard() {
        return clipboard;
      },
      get rev() {
        return currentRev;
      },
      get lastSavedAt() {
        return lastSavedAt;
      },
      get lastSavedKind() {
        return lastSavedKind;
      },
      // 查询
      findPage: (id) => findPage(content, id),
      findAxis: (id) => findAxis(content, id),
      findNode: (id) => findNode(content, id),
      locate: (id) => locateNode(content, id),
      containerList: (cid) => containerList(content, cid),
      unfiledId: unfiledContainerId,
      isInside: (nodeId, ancestorId) => isInside(content, nodeId, ancestorId),
      subtreeIds: (nodeId) => subtreeIds(content, nodeId),
      docOrder: (nodeId) => docOrder(content, nodeId),
      pageOrder: (pageId) => pageOrder(content, pageId || activePage().id),
      topmost: (ids) => topmost(content, ids),
      canContain: (containerId, ids) => canContain(content, containerId, ids),
      activePage,
      nodeCount: () => Object.keys(content.nodes).length,
      assetUsage: (assetId) => assetUsage(content, assetId),
      nextPageTitle: () => nextPageTitle(content),
      isInitialBlank: () => isInitialBlankProject(content),
      isCollapsed,
      isDirty,
      selectedIds: () => [...selection.nodeIds],
      linkIsValid: (link2, ownerId) => linkIsValid(content, link2, ownerId),
      // 修改
      commit,
      batch,
      addNodeToAxis,
      addChild,
      addSibling,
      addSiblingBefore,
      addUnfiled,
      addGlobalUnfiled,
      setUnfiledPositions,
      deleteNodes,
      deleteNode,
      moveNodes,
      moveNode,
      setField,
      setColorForNodes,
      addAsset,
      removeMedia,
      setMediaCaption,
      embedPathAssets,
      addLink,
      setLink,
      removeLink,
      pruneLinks: (deadNodes, deadAxes) => commit("清理失效链接", (draft) => {
        pruneLinksInDraft(draft, deadNodes, deadAxes);
      }),
      addPage,
      deletePage,
      setPageTitle,
      movePage,
      addAxis,
      deleteAxis,
      setAxisTitle,
      moveAxis,
      setProjectTitle,
      // 浏览状态与选择
      toggleCollapse,
      setActivePage,
      setView,
      setViewDefaults,
      setConnector,
      getTheme,
      setTheme,
      isFavoriteAxis,
      toggleFavoriteAxis,
      favoriteAxisIds,
      select,
      selectAll,
      // 剪贴板
      copyNodes,
      cutNodes,
      paste,
      duplicateNodes,
      // 历史与存取
      undo,
      redo,
      canUndo: () => undoStack.length > 0,
      canRedo: () => redoStack.length > 0,
      serialize,
      load,
      reset,
      markSaved,
      markUnsaved,
      subscribe
    };
  }

  // src/core/layout/snap-guides.ts
  function spansOverlap(a1, a2, b1, b2) {
    return Math.max(a1, b1) < Math.min(a2, b2);
  }
  function computeFreeformSnap(moving, peers, opts) {
    const threshold = opts?.threshold ?? 6;
    const defaultGap = opts?.defaultGap ?? 20;
    const minPad = opts?.minPad ?? 16;
    const baseX = Math.max(minPad, Math.round(moving.x));
    const baseY = Math.max(minPad, Math.round(moving.y));
    if (opts?.disableSnap || peers.length === 0) {
      return { x: baseX, y: baseY, snappedX: false, snappedY: false, guides: [] };
    }
    let bestX = null;
    let bestY = null;
    const tryX = (targetX, guideCoord, fromY, toY, kind) => {
      const clampedX = Math.max(minPad, targetX);
      const dist = Math.abs(baseX - clampedX);
      if (dist > threshold) return;
      if (!bestX || dist < bestX.dist || dist === bestX.dist && kind === "align" && bestX.guide.kind === "gap") {
        bestX = {
          pos: clampedX,
          dist,
          guide: {
            orientation: "v",
            coord: Math.round(guideCoord),
            from: Math.round(Math.min(fromY, toY)),
            to: Math.round(Math.max(fromY, toY)),
            kind
          }
        };
      }
    };
    const tryY = (targetY, guideCoord, fromX, toX, kind) => {
      const clampedY = Math.max(minPad, targetY);
      const dist = Math.abs(baseY - clampedY);
      if (dist > threshold) return;
      if (!bestY || dist < bestY.dist || dist === bestY.dist && kind === "align" && bestY.guide.kind === "gap") {
        bestY = {
          pos: clampedY,
          dist,
          guide: {
            orientation: "h",
            coord: Math.round(guideCoord),
            from: Math.round(Math.min(fromX, toX)),
            to: Math.round(Math.max(fromX, toX)),
            kind
          }
        };
      }
    };
    const mw = moving.width;
    const mh = moving.height;
    const mLeft = baseX;
    const mRight = baseX + mw;
    const mTop = baseY;
    const mBottom = baseY + mh;
    for (const peer of peers) {
      const pLeft = peer.x;
      const pRight = peer.x + peer.width;
      const pCx = peer.x + peer.width / 2;
      const pTop = peer.y;
      const pBottom = peer.y + peer.height;
      const pCy = peer.y + peer.height / 2;
      const spanFromY = Math.min(mTop, pTop) - 8;
      const spanToY = Math.max(mBottom, pBottom) + 8;
      const spanFromX = Math.min(mLeft, pLeft) - 8;
      const spanToX = Math.max(mRight, pRight) + 8;
      tryX(pLeft, pLeft, spanFromY, spanToY, "align");
      tryX(pRight, pRight, spanFromY, spanToY, "align");
      tryX(pCx - mw / 2, pCx, spanFromY, spanToY, "align");
      tryX(pRight - mw, pRight, spanFromY, spanToY, "align");
      tryX(pLeft - mw, pLeft, spanFromY, spanToY, "align");
      tryY(pTop, pTop, spanFromX, spanToX, "align");
      tryY(pBottom, pBottom, spanFromX, spanToX, "align");
      tryY(pCy - mh / 2, pCy, spanFromX, spanToX, "align");
      tryY(pBottom - mh, pBottom, spanFromX, spanToX, "align");
      tryY(pTop - mh, pTop, spanFromX, spanToX, "align");
      if (spansOverlap(mTop, mBottom, pTop, pBottom)) {
        const midY = (Math.max(mTop, pTop) + Math.min(mBottom, pBottom)) / 2;
        tryX(pRight + defaultGap, pRight + defaultGap / 2, midY - 12, midY + 12, "gap");
        tryX(pLeft - defaultGap - mw, pLeft - defaultGap / 2, midY - 12, midY + 12, "gap");
      }
      if (spansOverlap(mLeft, mRight, pLeft, pRight)) {
        const midX = (Math.max(mLeft, pLeft) + Math.min(mRight, pRight)) / 2;
        tryY(pBottom + defaultGap, pBottom + defaultGap / 2, midX - 12, midX + 12, "gap");
        tryY(pTop - defaultGap - mh, pTop - defaultGap / 2, midX - 12, midX + 12, "gap");
      }
    }
    if (peers.length >= 2) {
      const rowPeers = peers.filter((p) => spansOverlap(mTop, mBottom, p.y, p.y + p.height)).sort((a, b) => a.x - b.x);
      for (let i = 0; i < rowPeers.length - 1; i++) {
        const a = rowPeers[i];
        const b = rowPeers[i + 1];
        const gapAB = b.x - (a.x + a.width);
        if (gapAB < 4) continue;
        const midY = Math.max(mTop, a.y, b.y) + 12;
        tryX(b.x + b.width + gapAB, b.x + b.width + gapAB / 2, midY - 10, midY + 10, "gap");
        tryX(a.x - gapAB - mw, a.x - gapAB / 2, midY - 10, midY + 10, "gap");
        const avail = b.x - (a.x + a.width) - mw;
        if (avail >= 8) {
          const centeredX = a.x + a.width + avail / 2;
          tryX(centeredX, centeredX + mw / 2, midY - 12, midY + 12, "gap");
        }
      }
      const colPeers = peers.filter((p) => spansOverlap(mLeft, mRight, p.x, p.x + p.width)).sort((a, b) => a.y - b.y);
      for (let i = 0; i < colPeers.length - 1; i++) {
        const a = colPeers[i];
        const b = colPeers[i + 1];
        const gapAB = b.y - (a.y + a.height);
        if (gapAB < 4) continue;
        const midX = Math.max(mLeft, a.x, b.x) + 12;
        tryY(b.y + b.height + gapAB, b.y + b.height + gapAB / 2, midX - 10, midX + 10, "gap");
        tryY(a.y - gapAB - mh, a.y - gapAB / 2, midX - 10, midX + 10, "gap");
      }
    }
    const guides = [];
    const finalX = bestX ? bestX.pos : baseX;
    const finalY = bestY ? bestY.pos : baseY;
    if (bestX) guides.push(bestX.guide);
    if (bestY) guides.push(bestY.guide);
    return {
      x: Math.round(finalX),
      y: Math.round(finalY),
      snappedX: bestX !== null,
      snappedY: bestY !== null,
      guides
    };
  }
  function computeAutoTidyPositions(cards, containerWidth, gap = 20, padding = 20) {
    const result = {};
    const usableWidth = Math.max(260, containerWidth - padding * 2);
    let cursorX = padding;
    let cursorY = padding;
    let rowHeight = 0;
    for (const card of cards) {
      const w = Math.max(120, Math.ceil(card.width || 180));
      const h2 = Math.max(48, Math.ceil(card.height || 72));
      if (cursorX > padding && cursorX + w - padding > usableWidth) {
        cursorX = padding;
        cursorY += rowHeight + gap;
        rowHeight = 0;
      }
      result[card.id] = { x: cursorX, y: cursorY };
      cursorX += w + gap;
      if (h2 > rowHeight) rowHeight = h2;
    }
    return result;
  }
  function findNextFreeSlot(existing, cardWidth = 180, cardHeight = 76, containerWidth = 860, gap = 20, padding = 20) {
    if (existing.length === 0) return { x: padding, y: padding };
    const maxX = Math.max(padding + cardWidth, containerWidth - padding - cardWidth);
    for (let y = padding; y < padding + 2400; y += Math.max(44, Math.round(cardHeight * 0.6))) {
      for (let x = padding; x <= maxX; x += cardWidth + gap) {
        const collides = existing.some(
          (box) => x < box.x + box.width + gap / 2 && x + cardWidth + gap / 2 > box.x && y < box.y + box.height + gap / 2 && y + cardHeight + gap / 2 > box.y
        );
        if (!collides) return { x, y };
      }
    }
    const lowest = existing.reduce((m, b) => Math.max(m, b.y + b.height), padding);
    return { x: padding, y: lowest + gap };
  }

  // src/core/search/search.ts
  var MAX_TRAVERSAL_STEPS2 = 2e5;
  var OTHER_PAGE_PENALTY = 1e3;
  function keywords(query) {
    return String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  }
  function hasWord(text, word) {
    return Boolean(text) && String(text).toLowerCase().includes(word);
  }
  function linkTextOf(content, node) {
    return node.links.map((link2) => `${link2.label} ${link2.target} ${describeLink(content, link2)}`).join(" ");
  }
  function matchNode(content, node, words) {
    if (words.length === 0) return null;
    const buckets = [
      { label: "标题", weight: 0, text: node.title, hits: [] },
      { label: "时刻", weight: 20, text: node.time, hits: [] },
      { label: "正文", weight: 40, text: node.body, hits: [] },
      { label: "链接", weight: 60, text: linkTextOf(content, node), hits: [] }
    ];
    for (const bucket of buckets) {
      bucket.hits = words.filter((word) => hasWord(bucket.text, word));
    }
    const covered = words.every(
      (word) => buckets.some((bucket) => bucket.hits.includes(word))
    );
    if (!covered) return null;
    const fields = [];
    let score = 0;
    for (const bucket of buckets) {
      if (bucket.hits.length === 0) continue;
      fields.push(bucket.label);
      score += bucket.weight;
    }
    return { fields, score };
  }
  function excerpt(text, words) {
    if (!text) return "";
    let lower = "";
    const lowerToOrig = [];
    for (let i = 0; i < text.length; i++) {
      const part = text[i].toLowerCase();
      for (let j = 0; j < part.length; j++) {
        lowerToOrig.push(i);
      }
      lower += part;
    }
    let lowerAt = -1;
    for (const word of words) {
      if (!word) continue;
      const found = lower.indexOf(word);
      if (found >= 0) {
        lowerAt = found;
        break;
      }
    }
    if (lowerAt < 0) return text.slice(0, 60);
    const at = lowerToOrig[lowerAt] ?? 0;
    const start = Math.max(0, at - 20);
    const piece = text.slice(start, start + 70);
    return (start > 0 ? "…" : "") + piece + (start + 70 < text.length ? "…" : "");
  }
  function searchNodes(content, activePageId, query, opts) {
    const words = keywords(query);
    if (words.length === 0) return [];
    const scope = opts?.scope === "page" ? "page" : "all";
    const pages = scope === "page" ? (() => {
      const p = findPage(content, activePageId);
      return p ? [p] : [];
    })() : content.pages;
    const found = [];
    const seen = /* @__PURE__ */ new Set();
    const scanRoots = (page, axis, roots) => {
      const stack = [];
      for (let i = roots.length - 1; i >= 0; i--) {
        const rootId = roots[i];
        if (rootId) stack.push(rootId);
      }
      let steps = 0;
      while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS2) {
        const id = stack.pop();
        if (!id || seen.has(id) || !hasOwn(content.nodes, id)) continue;
        seen.add(id);
        const node = findNode(content, id);
        if (!node) continue;
        const hit = matchNode(content, node, words);
        if (hit) {
          const path = nodePath(content, id);
          const ancestors = path ? path.split(" › ") : [];
          ancestors.pop();
          const whereParts = axis === null ? [page.title, "未归类", ...ancestors] : [page.title, ...ancestors];
          found.push({
            nodeId: id,
            node,
            page,
            axis,
            fields: hit.fields,
            score: hit.score + (page.id === activePageId ? 0 : OTHER_PAGE_PENALTY),
            path,
            where: whereParts.join(" › ")
          });
        }
        for (let i = node.children.length - 1; i >= 0; i--) {
          const childId = node.children[i];
          if (childId) stack.push(childId);
        }
      }
    };
    for (const page of pages) {
      for (const axis of page.axes) {
        scanRoots(page, axis, axis.nodes);
      }
      scanRoots(page, null, page.unfiled);
    }
    if (scope !== "page" && Array.isArray(content.globalUnfiled) && content.globalUnfiled.length > 0 && content.pages[0]) {
      const gPage = content.pages[0];
      const stack = [];
      for (let i = content.globalUnfiled.length - 1; i >= 0; i--) {
        const rootId = content.globalUnfiled[i];
        if (rootId) stack.push(rootId);
      }
      let steps = 0;
      while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS2) {
        const id = stack.pop();
        if (!id || seen.has(id) || !hasOwn(content.nodes, id)) continue;
        seen.add(id);
        const node = findNode(content, id);
        if (!node) continue;
        const hit = matchNode(content, node, words);
        if (hit) {
          const path = nodePath(content, id);
          const ancestors = path ? path.split(" › ") : [];
          ancestors.pop();
          found.push({
            nodeId: id,
            node,
            page: gPage,
            axis: null,
            fields: hit.fields,
            score: hit.score,
            path,
            where: ["项目全局游离", ...ancestors].join(" › ")
          });
        }
        for (let i = node.children.length - 1; i >= 0; i--) {
          const childId = node.children[i];
          if (childId) stack.push(childId);
        }
      }
    }
    if (found.length > 1) {
      const orderMap = buildDocOrderMap(content);
      found.sort((a, b) => {
        if (a.score !== b.score) return a.score - b.score;
        const oa = orderMap.get(a.nodeId) ?? Number.MAX_SAFE_INTEGER;
        const ob = orderMap.get(b.nodeId) ?? Number.MAX_SAFE_INTEGER;
        return oa - ob;
      });
    }
    return found;
  }

  // src/core/paste/parse-paste.ts
  var NODE_CLIP_PREFIX = "timeline-edit:node:";
  var BULLET_PREFIX_RE = /^[\s\u3000]*(?:[-*+]|\d+[.)]|[一二三四五六七八九十]+[、.])\s+/;
  var LOCAL_FILE_EXTENSIONS = /* @__PURE__ */ new Set([
    "md",
    "markdown",
    "txt",
    "pdf",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "csv",
    "json",
    "yaml",
    "yml",
    "toml",
    "ini",
    "log",
    "png",
    "jpg",
    "jpeg",
    "gif",
    "webp",
    "svg",
    "bmp",
    "ico",
    "mp4",
    "webm",
    "mov",
    "mkv",
    "avi",
    "mp3",
    "wav",
    "ogg",
    "flac",
    "m4a",
    "aac",
    "zip",
    "rar",
    "7z",
    "tar",
    "gz",
    "ts",
    "js",
    "tsx",
    "jsx",
    "py",
    "rs",
    "go",
    "java",
    "c",
    "cpp",
    "h",
    "css",
    "scss",
    "less",
    "xml",
    "sql",
    "exe",
    "dll",
    "bat",
    "ps1"
  ]);
  function encodeNodeClipMarker(ids) {
    return NODE_CLIP_PREFIX + ids.join(",");
  }
  function decodeNodeClipMarker(text) {
    if (typeof text !== "string" || !text.startsWith(NODE_CLIP_PREFIX)) {
      return null;
    }
    const ids = text.slice(NODE_CLIP_PREFIX.length).split(",").map((s) => s.trim()).filter(Boolean);
    return ids.length > 0 ? ids : null;
  }
  function asUrl(text) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed || /\s/.test(trimmed)) return null;
    if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return trimmed;
    if (/^[\w-]+(\.[\w-]+)+(\/[^\s]*)?$/.test(trimmed) && !/^[a-z]:\\/i.test(trimmed)) {
      const hostPart = trimmed.split("/")[0] ?? "";
      const dotIdx = hostPart.lastIndexOf(".");
      const hostExt = dotIdx >= 0 ? hostPart.slice(dotIdx + 1).toLowerCase() : "";
      if (hostExt && LOCAL_FILE_EXTENSIONS.has(hostExt)) return null;
      return `https://${trimmed}`;
    }
    return null;
  }
  function asPath(text) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed || /\n/.test(trimmed)) return null;
    if (/^[a-zA-Z]:[\\/]/.test(trimmed)) return trimmed;
    if (/^\\\\[\w.-]+\\/.test(trimmed)) return trimmed;
    if (trimmed.length > 1 && /^\/(?!\/|\s)[^\r\n\x00:*?"<>|]+$/.test(trimmed) && !/\s$/.test(trimmed)) {
      return trimmed;
    }
    return null;
  }
  function parseOutline(text) {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    const rows = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      let indent = 0;
      let i = 0;
      for (; i < line.length; i++) {
        const ch = line[i];
        if (ch === "	") indent += 4;
        else if (ch === " ") indent += 1;
        else if (ch === "　") indent += 2;
        else break;
      }
      let rest = line.slice(i);
      const hadBullet = BULLET_PREFIX_RE.test(rest);
      if (hadBullet) {
        rest = rest.replace(BULLET_PREFIX_RE, "");
      }
      rows.push({ indent, title: rest.trim(), bullet: hadBullet });
    }
    if (rows.length === 0) return null;
    const indents = rows.map((r) => r.indent);
    const levels = Array.from(new Set(indents)).sort((a, b) => a - b);
    const hasNesting = levels.length >= 2;
    const bulletCount = rows.filter((r) => r.bullet).length;
    if (!hasNesting && bulletCount < 2) return null;
    return rows.map((row) => ({
      title: row.title,
      depth: levels.indexOf(row.indent)
    }));
  }
  function buildOutlineTree(rows) {
    const roots = [];
    const stack = [];
    for (const row of rows) {
      const depth = Number.isFinite(row.depth) ? Math.max(0, Math.floor(row.depth)) : 0;
      stack.length = Math.min(stack.length, depth);
      const node = {
        title: row.title,
        depth,
        children: []
      };
      if (depth === 0 || stack.length === 0) {
        roots.push(node);
      } else {
        const parent = stack[depth - 1] ?? stack[stack.length - 1];
        if (parent) {
          parent.children.push(node);
        } else {
          roots.push(node);
        }
      }
      stack[depth] = node;
    }
    return roots;
  }
  function classifyPasteText(plainText) {
    const raw = typeof plainText === "string" ? plainText : "";
    const nodeIds = decodeNodeClipMarker(raw);
    if (nodeIds !== null) {
      return { kind: "nodes", ids: nodeIds };
    }
    const url = asUrl(raw);
    if (url !== null) {
      return { kind: "url", url };
    }
    const path = asPath(raw);
    if (path !== null) {
      return { kind: "path", path };
    }
    const outline = parseOutline(raw);
    if (outline !== null) {
      return { kind: "outline", rows: outline };
    }
    if (raw.trim()) {
      return { kind: "text", text: raw };
    }
    return { kind: "none" };
  }
  function applyParsedOutlineToStore(store, targetParentId, items) {
    if (items.length === 0) {
      return { rootNodeId: null, createdIds: [], count: 0 };
    }
    if (targetParentId !== null && !store.findNode(targetParentId)) {
      return { rootNodeId: null, createdIds: [], count: 0 };
    }
    let effectiveRootId = targetParentId;
    const createdIds = [];
    const stack = [];
    store.batch("粘贴大纲", () => {
      if (effectiveRootId === null) {
        const pageId = store.activePage().id;
        effectiveRootId = store.addUnfiled(pageId);
      }
      if (!effectiveRootId) return;
      const hostId = effectiveRootId;
      for (const item of items) {
        const depth = Math.max(0, Math.floor(item.depth));
        stack.length = Math.min(stack.length, depth);
        const parentId = depth === 0 ? hostId : stack[depth - 1] ?? hostId;
        const id = store.addChild(parentId);
        if (!id) continue;
        store.setField(id, "title", item.title);
        createdIds.push(id);
        stack[depth] = id;
      }
    });
    return {
      rootNodeId: effectiveRootId,
      createdIds,
      count: createdIds.length
    };
  }

  // node_modules/diff/libesm/diff/base.js
  var Diff = class {
    diff(oldStr, newStr, options2 = {}) {
      let callback;
      if (typeof options2 === "function") {
        callback = options2;
        options2 = {};
      } else if ("callback" in options2) {
        callback = options2.callback;
      }
      const oldString = this.castInput(oldStr, options2);
      const newString = this.castInput(newStr, options2);
      const oldTokens = this.removeEmpty(this.tokenize(oldString, options2));
      const newTokens = this.removeEmpty(this.tokenize(newString, options2));
      return this.diffWithOptionsObj(oldTokens, newTokens, options2, callback);
    }
    diffWithOptionsObj(oldTokens, newTokens, options2, callback) {
      var _a;
      const done = (value) => {
        value = this.postProcess(value, options2);
        if (callback) {
          setTimeout(function() {
            callback(value);
          }, 0);
          return void 0;
        } else {
          return value;
        }
      };
      const newLen = newTokens.length, oldLen = oldTokens.length;
      let editLength = 1;
      let maxEditLength = newLen + oldLen;
      if (options2.maxEditLength != null) {
        maxEditLength = Math.min(maxEditLength, options2.maxEditLength);
      }
      const maxExecutionTime = (_a = options2.timeout) !== null && _a !== void 0 ? _a : Infinity;
      const abortAfterTimestamp = Date.now() + maxExecutionTime;
      const bestPath = [{ oldPos: -1, lastComponent: void 0 }];
      let newPos = this.extractCommon(bestPath[0], newTokens, oldTokens, 0, options2);
      if (bestPath[0].oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
        return done(this.buildValues(bestPath[0].lastComponent, newTokens, oldTokens));
      }
      let minDiagonalToConsider = -Infinity, maxDiagonalToConsider = Infinity;
      const execEditLength = () => {
        for (let diagonalPath = Math.max(minDiagonalToConsider, -editLength); diagonalPath <= Math.min(maxDiagonalToConsider, editLength); diagonalPath += 2) {
          let basePath;
          const removePath = bestPath[diagonalPath - 1], addPath = bestPath[diagonalPath + 1];
          if (removePath) {
            bestPath[diagonalPath - 1] = void 0;
          }
          let canAdd = false;
          if (addPath) {
            const addPathNewPos = addPath.oldPos - diagonalPath;
            canAdd = addPath && 0 <= addPathNewPos && addPathNewPos < newLen;
          }
          const canRemove = removePath && removePath.oldPos + 1 < oldLen;
          if (!canAdd && !canRemove) {
            bestPath[diagonalPath] = void 0;
            continue;
          }
          if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) {
            basePath = this.addToPath(addPath, true, false, 0, options2);
          } else {
            basePath = this.addToPath(removePath, false, true, 1, options2);
          }
          newPos = this.extractCommon(basePath, newTokens, oldTokens, diagonalPath, options2);
          if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
            return done(this.buildValues(basePath.lastComponent, newTokens, oldTokens)) || true;
          } else {
            bestPath[diagonalPath] = basePath;
            if (basePath.oldPos + 1 >= oldLen) {
              maxDiagonalToConsider = Math.min(maxDiagonalToConsider, diagonalPath - 1);
            }
            if (newPos + 1 >= newLen) {
              minDiagonalToConsider = Math.max(minDiagonalToConsider, diagonalPath + 1);
            }
          }
        }
        editLength++;
      };
      if (callback) {
        (function exec() {
          setTimeout(function() {
            if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) {
              return callback(void 0);
            }
            if (!execEditLength()) {
              exec();
            }
          }, 0);
        })();
      } else {
        while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
          const ret = execEditLength();
          if (ret) {
            return ret;
          }
        }
      }
    }
    addToPath(path, added, removed, oldPosInc, options2) {
      const last = path.lastComponent;
      if (last && !options2.oneChangePerToken && last.added === added && last.removed === removed) {
        return {
          oldPos: path.oldPos + oldPosInc,
          lastComponent: { count: last.count + 1, added, removed, previousComponent: last.previousComponent }
        };
      } else {
        return {
          oldPos: path.oldPos + oldPosInc,
          lastComponent: { count: 1, added, removed, previousComponent: last }
        };
      }
    }
    extractCommon(basePath, newTokens, oldTokens, diagonalPath, options2) {
      const newLen = newTokens.length, oldLen = oldTokens.length;
      let oldPos = basePath.oldPos, newPos = oldPos - diagonalPath, commonCount = 0;
      while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldTokens[oldPos + 1], newTokens[newPos + 1], options2)) {
        newPos++;
        oldPos++;
        commonCount++;
        if (options2.oneChangePerToken) {
          basePath.lastComponent = { count: 1, previousComponent: basePath.lastComponent, added: false, removed: false };
        }
      }
      if (commonCount && !options2.oneChangePerToken) {
        basePath.lastComponent = { count: commonCount, previousComponent: basePath.lastComponent, added: false, removed: false };
      }
      basePath.oldPos = oldPos;
      return newPos;
    }
    equals(left, right, options2) {
      if (options2.comparator) {
        return options2.comparator(left, right);
      } else {
        return left === right || !!options2.ignoreCase && left.toLowerCase() === right.toLowerCase();
      }
    }
    removeEmpty(array) {
      const ret = [];
      for (let i = 0; i < array.length; i++) {
        if (array[i]) {
          ret.push(array[i]);
        }
      }
      return ret;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    castInput(value, options2) {
      return value;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    tokenize(value, options2) {
      return Array.from(value);
    }
    join(chars) {
      return chars.join("");
    }
    postProcess(changeObjects, options2) {
      return changeObjects;
    }
    get useLongestToken() {
      return false;
    }
    buildValues(lastComponent, newTokens, oldTokens) {
      const components = [];
      let nextComponent;
      while (lastComponent) {
        components.push(lastComponent);
        nextComponent = lastComponent.previousComponent;
        delete lastComponent.previousComponent;
        lastComponent = nextComponent;
      }
      components.reverse();
      const componentLen = components.length;
      let componentPos = 0, newPos = 0, oldPos = 0;
      for (; componentPos < componentLen; componentPos++) {
        const component = components[componentPos];
        if (!component.removed) {
          if (!component.added && this.useLongestToken) {
            let value = newTokens.slice(newPos, newPos + component.count);
            value = value.map(function(value2, i) {
              const oldValue = oldTokens[oldPos + i];
              return oldValue.length > value2.length ? oldValue : value2;
            });
            component.value = this.join(value);
          } else {
            component.value = this.join(newTokens.slice(newPos, newPos + component.count));
          }
          newPos += component.count;
          if (!component.added) {
            oldPos += component.count;
          }
        } else {
          component.value = this.join(oldTokens.slice(oldPos, oldPos + component.count));
          oldPos += component.count;
        }
      }
      return components;
    }
  };

  // node_modules/diff/libesm/diff/line.js
  var LineDiff = class extends Diff {
    constructor() {
      super(...arguments);
      this.tokenize = tokenize;
    }
    equals(left, right, options2) {
      if (options2.ignoreWhitespace) {
        if (!options2.newlineIsToken || !left.includes("\n")) {
          left = left.trim();
        }
        if (!options2.newlineIsToken || !right.includes("\n")) {
          right = right.trim();
        }
      } else if (options2.ignoreNewlineAtEof && !options2.newlineIsToken) {
        if (left.endsWith("\n")) {
          left = left.slice(0, -1);
        }
        if (right.endsWith("\n")) {
          right = right.slice(0, -1);
        }
      }
      return super.equals(left, right, options2);
    }
  };
  var lineDiff = new LineDiff();
  function diffLines(oldStr, newStr, options2) {
    return lineDiff.diff(oldStr, newStr, options2);
  }
  function tokenize(value, options2) {
    if (options2.stripTrailingCr) {
      value = value.replace(/\r\n/g, "\n");
    }
    const retLines = [], linesAndNewlines = value.split(/(\n|\r\n)/);
    if (!linesAndNewlines[linesAndNewlines.length - 1]) {
      linesAndNewlines.pop();
    }
    for (let i = 0; i < linesAndNewlines.length; i++) {
      const line = linesAndNewlines[i];
      if (i % 2 && !options2.newlineIsToken) {
        retLines[retLines.length - 1] += line;
      } else {
        retLines.push(line);
      }
    }
    return retLines;
  }

  // src/core/merge/merge.ts
  var TYPE_LABEL = {
    page: "页面",
    axis: "时间轴",
    node: "节点",
    asset: "素材"
  };
  var FIELD_LABEL = {
    title: "标题",
    body: "正文",
    time: "时刻",
    color: "标记色",
    media: "媒体",
    links: "链接",
    name: "名称",
    mime: "类型",
    mode: "保存方式",
    path: "路径",
    file: "包内文件"
  };
  var NODE_FIELDS = ["title", "body", "time", "color", "media", "links"];
  var ASSET_FIELDS = ["name", "mime", "mode", "path", "file"];
  var TITLE_FIELDS = ["title"];
  var ENTITY_TYPES = ["page", "axis", "node", "asset"];
  var PLACED_TYPES = ["page", "axis", "node"];
  function cloneValue(value) {
    if (value === void 0 || value === null || typeof value !== "object") {
      return value;
    }
    return structuredClone(value);
  }
  function isPlainObject3(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function deepEqual(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
      return false;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (!isPlainObject3(a) || !isPlainObject3(b)) return false;
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
      if (!hasOwn(b, key)) return false;
      if (!deepEqual(a[key], b[key])) return false;
    }
    return true;
  }
  function equalStringArray(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }
  function equalMediaArray(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      const y = b[i];
      if (!x || !y || x.asset !== y.asset || x.caption !== y.caption) return false;
    }
    return true;
  }
  function equalLinkArray(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      const y = b[i];
      if (!x || !y || x.type !== y.type || x.target !== y.target || x.label !== y.label) {
        return false;
      }
    }
    return true;
  }
  function eqProject(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    if (a.meta.title !== b.meta.title) return false;
    const assetKeysA = Object.keys(a.assets);
    const assetKeysB = Object.keys(b.assets);
    if (assetKeysA.length !== assetKeysB.length) return false;
    for (const id of assetKeysA) {
      if (!hasOwn(b.assets, id)) return false;
      const aa = a.assets[id];
      const ab = b.assets[id];
      if (!aa || !ab) return false;
      if (aa.name !== ab.name || aa.mime !== ab.mime || aa.mode !== ab.mode || aa.path !== ab.path || aa.file !== ab.file) {
        return false;
      }
    }
    if (!equalStringArray(a.globalUnfiled ?? [], b.globalUnfiled ?? [])) return false;
    if (a.pages.length !== b.pages.length) return false;
    for (let pi = 0; pi < a.pages.length; pi++) {
      const pa = a.pages[pi];
      const pb = b.pages[pi];
      if (!pa || !pb) return false;
      if (pa.id !== pb.id || pa.title !== pb.title) return false;
      if (!equalStringArray(pa.unfiled, pb.unfiled)) return false;
      if (pa.axes.length !== pb.axes.length) return false;
      for (let ai = 0; ai < pa.axes.length; ai++) {
        const xa = pa.axes[ai];
        const xb = pb.axes[ai];
        if (!xa || !xb) return false;
        if (xa.id !== xb.id || xa.title !== xb.title) return false;
        if (!equalStringArray(xa.nodes, xb.nodes)) return false;
      }
    }
    const nodeKeysA = Object.keys(a.nodes);
    const nodeKeysB = Object.keys(b.nodes);
    if (nodeKeysA.length !== nodeKeysB.length) return false;
    for (const id of nodeKeysA) {
      if (!hasOwn(b.nodes, id)) return false;
      const na = a.nodes[id];
      const nb = b.nodes[id];
      if (!na || !nb) return false;
      if (na.id !== nb.id || na.title !== nb.title || na.body !== nb.body || na.time !== nb.time || na.color !== nb.color) {
        return false;
      }
      if (!equalMediaArray(na.media, nb.media)) return false;
      if (!equalLinkArray(na.links, nb.links)) return false;
      if (!equalStringArray(na.children, nb.children)) return false;
    }
    return true;
  }
  function hashDigest(str) {
    let h1 = 2166136261;
    let h2 = 2654435769;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 16777619);
      h2 ^= code + (h1 >>> 16);
      h2 = Math.imul(h2, 2246822507);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}:${str.length}`;
  }
  function precomputeNodeSignatures(idx) {
    const allIds = Object.keys(idx.nodes);
    for (const id of allIds) {
      const node = idx.nodes[id];
      const container = hasOwn(idx.placements, id) ? idx.placements[id]?.container ?? null : null;
      idx.ownNodeSig.set(
        id,
        JSON.stringify({
          id: node.id,
          title: node.title,
          body: node.body,
          time: node.time,
          color: node.color,
          media: node.media,
          links: node.links,
          container,
          children: node.children
        })
      );
    }
    const active = /* @__PURE__ */ new Set();
    const stack = [];
    for (const rootId of allIds) {
      if (idx.subtreeSig.has(rootId)) continue;
      stack.push({ id: rootId, expanded: false });
      while (stack.length > 0) {
        const frame = stack.pop();
        if (idx.subtreeSig.has(frame.id)) continue;
        if (!hasOwn(idx.nodes, frame.id)) continue;
        const node = idx.nodes[frame.id];
        if (!frame.expanded) {
          if (active.has(frame.id)) continue;
          active.add(frame.id);
          stack.push({ id: frame.id, expanded: true });
          for (let i = node.children.length - 1; i >= 0; i--) {
            const cid = node.children[i];
            if (cid && hasOwn(idx.nodes, cid) && !idx.subtreeSig.has(cid) && !active.has(cid)) {
              stack.push({ id: cid, expanded: false });
            }
          }
        } else {
          active.delete(frame.id);
          const own = idx.ownNodeSig.get(frame.id) ?? "";
          let combined = own;
          if (node.children.length > 0) {
            const childParts = new Array(node.children.length);
            for (let i = 0; i < node.children.length; i++) {
              const cid = node.children[i];
              childParts[i] = idx.subtreeSig.get(cid) ?? `cycle:${cid}`;
            }
            combined = `${own}|[${childParts.join(",")}]`;
          }
          idx.subtreeSig.set(frame.id, hashDigest(combined));
        }
      }
    }
  }
  function indexProject(project) {
    const idx = {
      pages: {},
      axes: {},
      nodes: {},
      assets: {},
      containers: {},
      placements: {},
      ownNodeSig: /* @__PURE__ */ new Map(),
      subtreeSig: /* @__PURE__ */ new Map()
    };
    if (!project) return idx;
    const pageIds = [];
    for (let pi = 0; pi < project.pages.length; pi++) {
      const pg = project.pages[pi];
      if (!pg) continue;
      setOwn(idx.pages, pg.id, pg);
      pageIds.push(pg.id);
      setOwn(idx.placements, pg.id, { container: "pages", index: pi });
      const axisIds = [];
      for (let ai = 0; ai < pg.axes.length; ai++) {
        const ax = pg.axes[ai];
        if (!ax) continue;
        setOwn(idx.axes, ax.id, ax);
        axisIds.push(ax.id);
        setOwn(idx.placements, ax.id, { container: `page:${pg.id}:axes`, index: ai });
        const axNodes = ax.nodes.slice();
        setOwn(idx.containers, `axis:${ax.id}:nodes`, axNodes);
        for (let ni = 0; ni < axNodes.length; ni++) {
          const nid = axNodes[ni];
          if (nid) setOwn(idx.placements, nid, { container: `axis:${ax.id}:nodes`, index: ni });
        }
      }
      setOwn(idx.containers, `page:${pg.id}:axes`, axisIds);
      const unfiled = pg.unfiled.slice();
      setOwn(idx.containers, `page:${pg.id}:unfiled`, unfiled);
      for (let ni = 0; ni < unfiled.length; ni++) {
        const nid = unfiled[ni];
        if (nid) setOwn(idx.placements, nid, { container: `page:${pg.id}:unfiled`, index: ni });
      }
    }
    const gList = Array.isArray(project.globalUnfiled) ? project.globalUnfiled.slice() : [];
    setOwn(idx.containers, "globalUnfiled", gList);
    for (let gi = 0; gi < gList.length; gi++) {
      const nid = gList[gi];
      if (nid) setOwn(idx.placements, nid, { container: "globalUnfiled", index: gi });
    }
    setOwn(idx.containers, "pages", pageIds);
    for (const id of Object.keys(project.nodes)) {
      const node = project.nodes[id];
      if (!node) continue;
      setOwn(idx.nodes, id, node);
      const children = node.children.slice();
      setOwn(idx.containers, `node:${id}:children`, children);
      for (let ci = 0; ci < children.length; ci++) {
        const cid = children[ci];
        if (cid) setOwn(idx.placements, cid, { container: `node:${id}:children`, index: ci });
      }
    }
    for (const id of Object.keys(project.assets)) {
      const asset = project.assets[id];
      if (!asset) continue;
      setOwn(idx.assets, id, asset);
    }
    precomputeNodeSignatures(idx);
    return idx;
  }
  function getEntityMap(idx, type) {
    if (type === "page") return idx.pages;
    if (type === "axis") return idx.axes;
    if (type === "node") return idx.nodes;
    return idx.assets;
  }
  function hasEntity(idx, type, id) {
    return hasOwn(getEntityMap(idx, type), id);
  }
  function axisSignature(idx, axisId) {
    if (!hasOwn(idx.axes, axisId)) return "";
    const axis = idx.axes[axisId];
    const container = hasOwn(idx.placements, axisId) ? idx.placements[axisId]?.container ?? null : null;
    const nodeSigs = axis.nodes.map((nid) => idx.subtreeSig.get(nid) ?? null);
    return hashDigest(
      JSON.stringify({
        title: axis.title,
        container,
        nodes: nodeSigs
      })
    );
  }
  function entitySignature(type, id, idx) {
    if (type === "node") {
      return idx.subtreeSig.get(id) ?? "";
    }
    if (type === "axis") {
      return axisSignature(idx, id);
    }
    if (type === "page") {
      if (!hasOwn(idx.pages, id)) return "";
      const page = idx.pages[id];
      return hashDigest(
        JSON.stringify({
          title: page.title,
          axes: page.axes.map((ax) => axisSignature(idx, ax.id)),
          unfiled: page.unfiled.map((nid) => idx.subtreeSig.get(nid) ?? null)
        })
      );
    }
    const asset = hasOwn(idx.assets, id) ? idx.assets[id] : void 0;
    if (!asset) return "";
    return JSON.stringify({
      name: asset.name,
      mime: asset.mime,
      mode: asset.mode,
      path: asset.path,
      file: asset.file
    });
  }
  function choiceOf(choices, id) {
    return hasOwn(choices, id) && choices[id] === "draft" ? "draft" : "local";
  }
  function itemTypeOfContainer(key) {
    if (key === "pages") return "page";
    if (key.endsWith(":axes")) return "axis";
    return "node";
  }
  function ownerOfContainer(key) {
    let m = /^page:(.+):(?:axes|unfiled)$/.exec(key);
    if (m?.[1]) return { type: "page", id: m[1] };
    m = /^axis:(.+):nodes$/.exec(key);
    if (m?.[1]) return { type: "axis", id: m[1] };
    m = /^node:(.+):children$/.exec(key);
    if (m?.[1]) return { type: "node", id: m[1] };
    return null;
  }
  function repairTreeStructure(pages, nodes, warnings, handledOrphans = /* @__PURE__ */ new Set(), globalUnfiled = []) {
    const usedPageIds = /* @__PURE__ */ new Set();
    const uniquePages = [];
    for (const pg of pages) {
      if (usedPageIds.has(pg.id)) continue;
      usedPageIds.add(pg.id);
      uniquePages.push(pg);
    }
    if (uniquePages.length === 0) {
      const fallback = emptyProject();
      uniquePages.push(...fallback.pages);
      warnings.push("合并后没有任何页面，已自动补一个空页面");
    }
    pages.splice(0, pages.length, ...uniquePages);
    const usedAxisIds = /* @__PURE__ */ new Set();
    for (const pg of pages) {
      const uniqueAxes = [];
      for (const ax of pg.axes) {
        if (usedAxisIds.has(ax.id)) continue;
        usedAxisIds.add(ax.id);
        uniqueAxes.push(ax);
      }
      if (uniqueAxes.length === 0) {
        let fallbackAxisId = uid("ax");
        while (usedAxisIds.has(fallbackAxisId)) fallbackAxisId = uid("ax");
        usedAxisIds.add(fallbackAxisId);
        uniqueAxes.push({ id: fallbackAxisId, title: "主时间轴", nodes: [] });
        warnings.push(`页面「${pg.title || "未命名"}」合并后没有时间轴，已自动补一条主时间轴`);
      }
      pg.axes = uniqueAxes;
    }
    const claimed = /* @__PURE__ */ new Set();
    const dedupeList = (list2) => {
      const out = [];
      for (const id of list2) {
        if (!id || !hasOwn(nodes, id) || claimed.has(id)) continue;
        claimed.add(id);
        out.push(id);
      }
      return out;
    };
    for (const pg of pages) {
      for (const ax of pg.axes) {
        ax.nodes = dedupeList(ax.nodes);
      }
      pg.unfiled = dedupeList(pg.unfiled);
    }
    const dedupedGlobal = dedupeList(globalUnfiled);
    globalUnfiled.splice(0, globalUnfiled.length, ...dedupedGlobal);
    const allNodeIds = Object.keys(nodes);
    for (const id of allNodeIds) {
      const node = nodes[id];
      if (!node) continue;
      node.children = node.children.filter((cid) => {
        if (!cid || cid === id || !hasOwn(nodes, cid) || claimed.has(cid)) return false;
        claimed.add(cid);
        return true;
      });
    }
    const visited = /* @__PURE__ */ new Set();
    const visitFrom = (roots) => {
      const stack = [];
      for (let i = roots.length - 1; i >= 0; i--) {
        const r = roots[i];
        if (r) stack.push(r);
      }
      while (stack.length > 0) {
        const id = stack.pop();
        if (visited.has(id) || !hasOwn(nodes, id)) continue;
        visited.add(id);
        const node = nodes[id];
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (cid && !visited.has(cid)) stack.push(cid);
        }
      }
    };
    for (const pg of pages) {
      for (const ax of pg.axes) {
        visitFrom(ax.nodes);
      }
      visitFrom(pg.unfiled);
    }
    if (globalUnfiled.length > 0) {
      visitFrom(globalUnfiled);
    }
    const firstPage = pages[0];
    if (visited.size < allNodeIds.length) {
      const parentOf = /* @__PURE__ */ new Map();
      for (const id of allNodeIds) {
        if (visited.has(id)) continue;
        const node = nodes[id];
        if (!node) continue;
        for (const cid of node.children) {
          if (!visited.has(cid)) parentOf.set(cid, id);
        }
      }
      const orphanRoots = [];
      for (const id of allNodeIds) {
        if (!visited.has(id) && !parentOf.has(id)) {
          orphanRoots.push(id);
        }
      }
      if (orphanRoots.length > 0) {
        firstPage.unfiled.push(...orphanRoots);
        visitFrom(orphanRoots);
        for (const orphanId of orphanRoots) {
          if (!handledOrphans.has(orphanId)) {
            const title = nodes[orphanId]?.title || "（无标题）";
            warnings.push(
              `节点「${title}」原所在容器已不存在，已移入「${firstPage.title || "未命名"}」的未归类区`
            );
          }
        }
      }
      while (visited.size < allNodeIds.length) {
        const cycleNodeId = allNodeIds.find((id) => !visited.has(id));
        if (!cycleNodeId) break;
        const parentId = parentOf.get(cycleNodeId);
        if (parentId && hasOwn(nodes, parentId)) {
          nodes[parentId].children = nodes[parentId].children.filter((cid) => cid !== cycleNodeId);
        }
        parentOf.delete(cycleNodeId);
        firstPage.unfiled.push(cycleNodeId);
        visitFrom([cycleNodeId]);
        const title = nodes[cycleNodeId]?.title || "（无标题）";
        warnings.push(
          `合并时检测到循环引用，已将节点「${title}」移至「${firstPage.title}」的未归类区`
        );
      }
    }
  }
  function mergeProjects(base, local, draft, choices = {}) {
    const B = indexProject(base);
    const L = indexProject(local);
    const D = indexProject(draft);
    const conflicts = [];
    const changes = [];
    const kept = {
      page: {},
      axis: {},
      node: {},
      asset: {}
    };
    const nameOf = (type, id) => {
      const entity = (hasEntity(D, type, id) ? getEntityMap(D, type)[id] : void 0) ?? (hasEntity(L, type, id) ? getEntityMap(L, type)[id] : void 0) ?? (hasEntity(B, type, id) ? getEntityMap(B, type)[id] : void 0);
      if (!entity || !isPlainObject3(entity)) return id;
      if (type === "node") return typeof entity.title === "string" && entity.title || "（无标题）";
      if (type === "page" || type === "axis") {
        return typeof entity.title === "string" && entity.title || "（未命名）";
      }
      return typeof entity.name === "string" && entity.name || id;
    };
    const labelOf = (type, id) => `${TYPE_LABEL[type]}「${nameOf(type, id)}」`;
    const containerName = (key) => {
      if (!key) return "（无）";
      if (key === "pages") return "页面列表";
      let m = /^page:(.+):axes$/.exec(key);
      if (m?.[1]) return `页面「${nameOf("page", m[1])}」的时间轴`;
      m = /^page:(.+):unfiled$/.exec(key);
      if (m?.[1]) return `页面「${nameOf("page", m[1])}」的未归类区`;
      m = /^axis:(.+):nodes$/.exec(key);
      if (m?.[1]) return `时间轴「${nameOf("axis", m[1])}」`;
      m = /^node:(.+):children$/.exec(key);
      if (m?.[1]) return `节点「${nameOf("node", m[1])}」的子节点`;
      return key;
    };
    for (const type of ENTITY_TYPES) {
      const allIds = /* @__PURE__ */ new Set();
      for (const idx of [B, L, D]) {
        for (const id of Object.keys(getEntityMap(idx, type))) {
          allIds.add(id);
        }
      }
      for (const id of allIds) {
        const eb = hasEntity(B, type, id);
        const el = hasEntity(L, type, id);
        const ed = hasEntity(D, type, id);
        if (el && ed) {
          setOwn(kept[type], id, true);
          continue;
        }
        if (!el && !ed) continue;
        if (!eb) {
          setOwn(kept[type], id, true);
          changes.push({
            id: `add:${type}:${id}`,
            kind: "add",
            source: el ? "local" : "draft",
            label: `${labelOf(type, id)}为${el ? "本地" : "草稿"}新增，自动并入`,
            entityType: type,
            entityId: id
          });
          continue;
        }
        const survivorIdx = el ? L : D;
        const modified = entitySignature(type, id, survivorIdx) !== entitySignature(type, id, B);
        if (!modified) {
          changes.push({
            id: `del:${type}:${id}`,
            kind: "delete",
            source: el ? "draft" : "local",
            label: `${labelOf(type, id)}被${el ? "草稿" : "本地"}删除，自动采用`,
            entityType: type,
            entityId: id
          });
          continue;
        }
        const cid = `delete:${type}:${id}`;
        const choice = choiceOf(choices, cid);
        const keep = choice === "local" ? el : ed;
        setOwn(kept[type], id, keep);
        conflicts.push({
          id: cid,
          kind: "delete",
          entityType: type,
          entityId: id,
          label: `${el ? "草稿删除了" : "本地删除了"}${labelOf(type, id)}${el ? "，但本地有修改" : "，但草稿有修改"}`,
          localExists: el,
          draftExists: ed,
          localName: el ? labelOf(type, id) : "（已删除）",
          draftName: ed ? labelOf(type, id) : "（已删除）"
        });
      }
    }
    const mergeField = (type, id, field2, label, baseVal, localVal, draftVal) => {
      if (deepEqual(localVal, draftVal)) return cloneValue(localVal);
      if (base !== null && deepEqual(localVal, baseVal)) {
        changes.push({
          id: `field:${type}:${id}:${field2}`,
          kind: "field",
          source: "draft",
          label: `${label}采用草稿的修改`,
          local: cloneValue(localVal),
          draft: cloneValue(draftVal)
        });
        return cloneValue(draftVal);
      }
      if (base !== null && deepEqual(draftVal, baseVal)) {
        changes.push({
          id: `field:${type}:${id}:${field2}`,
          kind: "field",
          source: "local",
          label: `${label}采用本地的修改`,
          local: cloneValue(localVal),
          draft: cloneValue(draftVal)
        });
        return cloneValue(localVal);
      }
      const cid = `${type}:${id}:${field2}`;
      conflicts.push({
        id: cid,
        kind: "field",
        entityType: type,
        entityId: id,
        field: field2,
        label,
        base: cloneValue(baseVal),
        local: cloneValue(localVal),
        draft: cloneValue(draftVal)
      });
      return cloneValue(choiceOf(choices, cid) === "draft" ? draftVal : localVal);
    };
    const mergeEntityFields = (type, id, fields) => {
      const b = hasEntity(B, type, id) ? getEntityMap(B, type)[id] : null;
      const l = hasEntity(L, type, id) ? getEntityMap(L, type)[id] : null;
      const d = hasEntity(D, type, id) ? getEntityMap(D, type)[id] : null;
      const out = {};
      if (!l || !d) {
        const only = l ?? d;
        if (only) {
          for (const f of fields) {
            setOwn(out, f, cloneValue(only[f]));
          }
        }
        return out;
      }
      for (const f of fields) {
        const label = `${labelOf(type, id)} · ${FIELD_LABEL[f] ?? f}`;
        setOwn(out, f, mergeField(type, id, f, label, b ? b[f] : void 0, l[f], d[f]));
      }
      return out;
    };
    const projectTitle = mergeField(
      "project",
      "meta",
      "title",
      "项目标题",
      base ? base.meta.title : void 0,
      local.meta.title,
      draft.meta.title
    );
    const pageFields = {};
    for (const id of Object.keys(kept.page)) {
      if (!kept.page[id]) continue;
      setOwn(pageFields, id, mergeEntityFields("page", id, TITLE_FIELDS));
    }
    const axisFields = {};
    for (const id of Object.keys(kept.axis)) {
      if (!kept.axis[id]) continue;
      setOwn(axisFields, id, mergeEntityFields("axis", id, TITLE_FIELDS));
    }
    const nodeFields = {};
    for (const id of Object.keys(kept.node)) {
      if (!kept.node[id]) continue;
      setOwn(nodeFields, id, mergeEntityFields("node", id, NODE_FIELDS));
    }
    const assetFields = {};
    for (const id of Object.keys(kept.asset)) {
      if (!kept.asset[id]) continue;
      setOwn(assetFields, id, mergeEntityFields("asset", id, ASSET_FIELDS));
    }
    const resolvedContainer = {
      page: {},
      axis: {},
      node: {}
    };
    for (const type of PLACED_TYPES) {
      for (const id of Object.keys(kept[type])) {
        if (!kept[type][id]) continue;
        const el = hasEntity(L, type, id);
        const ed = hasEntity(D, type, id);
        if (el && ed) {
          const pb = hasOwn(B.placements, id) ? B.placements[id]?.container ?? null : null;
          const pl = hasOwn(L.placements, id) ? L.placements[id]?.container ?? null : null;
          const pd = hasOwn(D.placements, id) ? D.placements[id]?.container ?? null : null;
          if (pl === pd) {
            setOwn(resolvedContainer[type], id, pl);
            continue;
          }
          if (pb !== null && pl === pb) {
            setOwn(resolvedContainer[type], id, pd);
            continue;
          }
          if (pb !== null && pd === pb) {
            setOwn(resolvedContainer[type], id, pl);
            continue;
          }
          const cid = `place:${type}:${id}`;
          conflicts.push({
            id: cid,
            kind: "placement",
            entityType: type,
            entityId: id,
            label: `${labelOf(type, id)}的位置`,
            base: pb,
            local: pl,
            draft: pd,
            localName: containerName(pl),
            draftName: containerName(pd)
          });
          setOwn(resolvedContainer[type], id, choiceOf(choices, cid) === "draft" ? pd : pl);
        } else {
          const one = el ? L : D;
          const container = hasOwn(one.placements, id) ? one.placements[id]?.container ?? null : null;
          setOwn(resolvedContainer[type], id, container);
        }
      }
    }
    const containerLabel = (key) => {
      if (key === "pages") return "页面顺序";
      let m = /^page:(.+):axes$/.exec(key);
      if (m?.[1]) {
        const title = (hasOwn(pageFields, m[1]) && typeof pageFields[m[1]]?.title === "string" ? pageFields[m[1]].title : "") || nameOf("page", m[1]);
        return `时间轴顺序 · 页面「${title}」`;
      }
      m = /^axis:(.+):nodes$/.exec(key);
      if (m?.[1]) {
        const title = (hasOwn(axisFields, m[1]) && typeof axisFields[m[1]]?.title === "string" ? axisFields[m[1]].title : "") || nameOf("axis", m[1]);
        return `节点顺序 · 时间轴「${title}」`;
      }
      m = /^page:(.+):unfiled$/.exec(key);
      if (m?.[1]) {
        const title = (hasOwn(pageFields, m[1]) && typeof pageFields[m[1]]?.title === "string" ? pageFields[m[1]].title : "") || nameOf("page", m[1]);
        return `未归类节点顺序 · 页面「${title}」`;
      }
      m = /^node:(.+):children$/.exec(key);
      if (m?.[1]) {
        const title = (hasOwn(nodeFields, m[1]) && typeof nodeFields[m[1]]?.title === "string" ? nodeFields[m[1]].title : "") || nameOf("node", m[1]);
        return `子节点顺序 · 节点「${title}」`;
      }
      return key;
    };
    const isKept = (type, id) => Boolean(hasOwn(kept[type], id) && kept[type][id]);
    const listFor = (sideIdx, otherIdx, key) => {
      const owner = ownerOfContainer(key);
      const itemType = itemTypeOfContainer(key);
      const resolved = resolvedContainer[itemType];
      let raw;
      if (owner && !hasEntity(sideIdx, owner.type, owner.id)) {
        if (!isKept(owner.type, owner.id)) return [];
        const source = hasEntity(B, owner.type, owner.id) ? B : otherIdx;
        raw = hasOwn(source.containers, key) ? source.containers[key] ?? [] : [];
      } else {
        raw = hasOwn(sideIdx.containers, key) ? sideIdx.containers[key] ?? [] : [];
      }
      return raw.filter((id) => isKept(itemType, id) && hasOwn(resolved, id) && resolved[id] === key);
    };
    const restoreDeleted = (sideIdx, baseRaw, sideList, itemType) => {
      const arr = sideList.slice();
      for (let basePos = 0; basePos < baseRaw.length; basePos++) {
        const id = baseRaw[basePos];
        if (!isKept(itemType, id)) continue;
        if (hasEntity(sideIdx, itemType, id)) continue;
        if (arr.includes(id)) continue;
        let at = -1;
        for (let i = basePos - 1; i >= 0; i--) {
          const prev = baseRaw[i];
          if (!prev) continue;
          const p = arr.indexOf(prev);
          if (p >= 0) {
            at = p + 1;
            break;
          }
        }
        if (at < 0) {
          for (let j = basePos + 1; j < baseRaw.length; j++) {
            const next = baseRaw[j];
            if (!next) continue;
            const n = arr.indexOf(next);
            if (n >= 0) {
              at = n;
              break;
            }
          }
        }
        if (at < 0) at = arr.length;
        arr.splice(at, 0, id);
      }
      return arr;
    };
    const mergeList = (key, baseList, localList, draftList) => {
      if (equalStringArray(localList, draftList)) return localList.slice();
      if (base !== null && equalStringArray(localList, baseList)) return draftList.slice();
      if (base !== null && equalStringArray(draftList, baseList)) return localList.slice();
      const itemType = itemTypeOfContainer(key);
      if (base === null) {
        const localSet = new Set(localList);
        const draftSet = new Set(draftList);
        const commonL = localList.filter((id) => draftSet.has(id));
        const commonD = draftList.filter((id) => localSet.has(id));
        let final2;
        if (!equalStringArray(commonL, commonD)) {
          const cid = `order:${key}`;
          conflicts.push({
            id: cid,
            kind: "order",
            container: key,
            label: containerLabel(key),
            base: [],
            local: commonL.slice(),
            draft: commonD.slice(),
            localNames: commonL.map((id) => nameOf(itemType, id)),
            draftNames: commonD.map((id) => nameOf(itemType, id))
          });
          final2 = (choiceOf(choices, cid) === "draft" ? commonD : commonL).slice();
        } else {
          final2 = commonL.slice();
        }
        const insertAddsNoBase = (sideList) => {
          for (let pos = 0; pos < sideList.length; pos++) {
            const id = sideList[pos];
            if (final2.includes(id)) continue;
            let at = -1;
            for (let i = pos - 1; i >= 0; i--) {
              const prev = sideList[i];
              if (!prev) continue;
              const p = final2.indexOf(prev);
              if (p >= 0) {
                at = p + 1;
                break;
              }
            }
            if (at < 0) at = 0;
            final2.splice(at, 0, id);
          }
        };
        insertAddsNoBase(localList);
        insertAddsNoBase(draftList);
        return final2;
      }
      const baseSet = new Set(baseList);
      const survivorsL = localList.filter((id) => baseSet.has(id));
      const survivorsD = draftList.filter((id) => baseSet.has(id));
      const localReordered = !equalStringArray(survivorsL, baseList);
      const draftReordered = !equalStringArray(survivorsD, baseList);
      let ordered = baseList.slice();
      if (localReordered && draftReordered) {
        if (!equalStringArray(survivorsL, survivorsD)) {
          const cid = `order:${key}`;
          conflicts.push({
            id: cid,
            kind: "order",
            container: key,
            label: containerLabel(key),
            base: baseList.slice(),
            local: survivorsL.slice(),
            draft: survivorsD.slice(),
            localNames: survivorsL.map((id) => nameOf(itemType, id)),
            draftNames: survivorsD.map((id) => nameOf(itemType, id))
          });
          ordered = (choiceOf(choices, cid) === "draft" ? survivorsD : survivorsL).slice();
        } else {
          ordered = survivorsL.slice();
        }
      } else if (localReordered) {
        ordered = survivorsL.slice();
      } else if (draftReordered) {
        ordered = survivorsD.slice();
      }
      const final = ordered.slice();
      const insertAdds = (adds, sideList) => {
        for (const id of adds) {
          if (final.includes(id)) continue;
          const pos = sideList.indexOf(id);
          let at = -1;
          for (let i = pos - 1; i >= 0; i--) {
            const prev = sideList[i];
            if (!prev) continue;
            const p = final.indexOf(prev);
            if (p >= 0) {
              at = p + 1;
              break;
            }
          }
          if (at < 0) at = 0;
          final.splice(at, 0, id);
        }
      };
      insertAdds(
        localList.filter((id) => !baseSet.has(id)),
        localList
      );
      insertAdds(
        draftList.filter((id) => !baseSet.has(id)),
        draftList
      );
      if (!equalStringArray(final, localList) && !equalStringArray(final, draftList)) {
        changes.push({
          id: `order:${key}`,
          kind: "order",
          source: "both",
          label: `${containerLabel(key)}已自动合并`
        });
      }
      return final;
    };
    const allContainerKeys = /* @__PURE__ */ new Set();
    for (const idx of [B, L, D]) {
      for (const key of Object.keys(idx.containers)) {
        allContainerKeys.add(key);
      }
    }
    const mergedLists = {};
    for (const key of allContainerKeys) {
      const owner = ownerOfContainer(key);
      if (owner && !isKept(owner.type, owner.id)) continue;
      const itemType = itemTypeOfContainer(key);
      const resolved = resolvedContainer[itemType];
      const baseRaw = (hasOwn(B.containers, key) ? B.containers[key] ?? [] : []).filter(
        (id) => isKept(itemType, id) && hasOwn(resolved, id) && resolved[id] === key
      );
      const localList = restoreDeleted(L, baseRaw, listFor(L, D, key), itemType);
      const draftList = restoreDeleted(D, baseRaw, listFor(D, L, key), itemType);
      setOwn(mergedLists, key, mergeList(key, baseRaw, localList, draftList));
    }
    const nowIso3 = (/* @__PURE__ */ new Date()).toISOString();
    const pages = [];
    const pageIds = hasOwn(mergedLists, "pages") ? mergedLists.pages ?? [] : [];
    for (const pid of pageIds) {
      if (!isKept("page", pid)) continue;
      const axisKey = `page:${pid}:axes`;
      const axisIds = hasOwn(mergedLists, axisKey) ? mergedLists[axisKey] ?? [] : [];
      const axes = [];
      for (const aid of axisIds) {
        if (!isKept("axis", aid)) continue;
        const aNodesKey = `axis:${aid}:nodes`;
        const aNodes = (hasOwn(mergedLists, aNodesKey) ? mergedLists[aNodesKey] ?? [] : []).filter(
          (nid) => isKept("node", nid)
        );
        const af = hasOwn(axisFields, aid) ? axisFields[aid] : void 0;
        axes.push({
          id: aid,
          title: typeof af?.title === "string" ? af.title : "",
          nodes: aNodes
        });
      }
      const unfiledKey = `page:${pid}:unfiled`;
      const unfiled = (hasOwn(mergedLists, unfiledKey) ? mergedLists[unfiledKey] ?? [] : []).filter(
        (nid) => isKept("node", nid)
      );
      const pf = hasOwn(pageFields, pid) ? pageFields[pid] : void 0;
      pages.push({
        id: pid,
        title: typeof pf?.title === "string" ? pf.title : "",
        axes,
        unfiled
      });
    }
    const nodes = {};
    for (const nid of Object.keys(kept.node)) {
      if (!kept.node[nid]) continue;
      const nf = hasOwn(nodeFields, nid) ? nodeFields[nid] : void 0;
      const childKey = `node:${nid}:children`;
      const children = (hasOwn(mergedLists, childKey) ? mergedLists[childKey] ?? [] : []).filter(
        (cid) => isKept("node", cid)
      );
      setOwn(nodes, nid, {
        id: nid,
        title: typeof nf?.title === "string" ? nf.title : "",
        body: typeof nf?.body === "string" ? nf.body : "",
        time: typeof nf?.time === "string" ? nf.time : "",
        color: typeof nf?.color === "string" ? nf.color : "",
        media: Array.isArray(nf?.media) ? cloneValue(nf.media) : [],
        links: Array.isArray(nf?.links) ? cloneValue(nf.links) : [],
        children
      });
    }
    const referencedAssetIds = /* @__PURE__ */ new Set();
    const refByLocal = /* @__PURE__ */ new Set();
    const refByDraft = /* @__PURE__ */ new Set();
    for (const nid of Object.keys(nodes)) {
      const node = nodes[nid];
      if (!node) continue;
      const localNode = hasOwn(L.nodes, nid) ? L.nodes[nid] : void 0;
      const draftNode = hasOwn(D.nodes, nid) ? D.nodes[nid] : void 0;
      for (const m of node.media) {
        referencedAssetIds.add(m.asset);
        if (localNode?.media.some((lm) => lm.asset === m.asset)) {
          refByLocal.add(m.asset);
        }
        if (draftNode?.media.some((dm) => dm.asset === m.asset)) {
          refByDraft.add(m.asset);
        }
      }
    }
    const allAssetIds = /* @__PURE__ */ new Set([
      ...Object.keys(kept.asset),
      ...referencedAssetIds
    ]);
    const assets = {};
    for (const aid of allAssetIds) {
      if (kept.asset[aid]) {
        const af = hasOwn(assetFields, aid) ? assetFields[aid] : void 0;
        setOwn(assets, aid, {
          name: typeof af?.name === "string" && af.name ? af.name : aid,
          mime: typeof af?.mime === "string" ? af.mime : "",
          mode: af?.mode === "path" ? "path" : "embed",
          path: typeof af?.path === "string" ? af.path : "",
          file: typeof af?.file === "string" ? af.file : ""
        });
        continue;
      }
      if (!referencedAssetIds.has(aid)) continue;
      const candidate = (refByLocal.has(aid) && hasEntity(L, "asset", aid) ? L.assets[aid] : void 0) ?? (refByDraft.has(aid) && hasEntity(D, "asset", aid) ? D.assets[aid] : void 0) ?? (hasEntity(L, "asset", aid) ? L.assets[aid] : void 0) ?? (hasEntity(D, "asset", aid) ? D.assets[aid] : void 0) ?? (hasEntity(B, "asset", aid) ? B.assets[aid] : void 0);
      if (!candidate) continue;
      setOwn(assets, aid, {
        name: candidate.name || aid,
        mime: candidate.mime || "",
        mode: candidate.mode === "path" ? "path" : "embed",
        path: candidate.path || "",
        file: candidate.file || ""
      });
    }
    const warnings = [];
    const handledOrphans = /* @__PURE__ */ new Set();
    const ensureFirstPage = () => {
      if (pages.length === 0) {
        const fallback = emptyProject(nowIso3);
        pages.push(...fallback.pages);
        warnings.push("合并后没有任何页面，已自动补一个空页面");
      }
      return pages[0];
    };
    const placedAxisIds = /* @__PURE__ */ new Set();
    for (const pg of pages) {
      for (const ax of pg.axes) {
        placedAxisIds.add(ax.id);
      }
    }
    for (const aid of Object.keys(kept.axis)) {
      if (!kept.axis[aid] || placedAxisIds.has(aid)) continue;
      const firstPage = ensureFirstPage();
      const aNodesKey = `axis:${aid}:nodes`;
      const aNodes = (hasOwn(mergedLists, aNodesKey) ? mergedLists[aNodesKey] ?? [] : []).filter(
        (nid) => isKept("node", nid)
      );
      const af = hasOwn(axisFields, aid) ? axisFields[aid] : void 0;
      const axisTitle = typeof af?.title === "string" && af.title || nameOf("axis", aid);
      firstPage.axes.push({ id: aid, title: axisTitle, nodes: aNodes });
      placedAxisIds.add(aid);
      warnings.push(
        `时间轴「${axisTitle}」原所在页面已删除，已自动移入「${firstPage.title || "未命名"}」`
      );
    }
    for (const nid of Object.keys(nodes)) {
      const targetKey = hasOwn(resolvedContainer.node, nid) ? resolvedContainer.node[nid] ?? null : null;
      if (!targetKey) continue;
      const owner = ownerOfContainer(targetKey);
      if (!owner || isKept(owner.type, owner.id)) continue;
      const firstPage = ensureFirstPage();
      const pb = hasOwn(B.placements, nid) ? B.placements[nid]?.container ?? null : null;
      const isMoved = pb !== null && pb !== targetKey;
      const title = nodes[nid]?.title || "（无标题）";
      const ownerLabel = owner.type === "axis" ? "时间轴" : owner.type === "page" ? "页面" : "父节点";
      firstPage.unfiled.push(nid);
      handledOrphans.add(nid);
      warnings.push(
        `节点「${title}」${isMoved ? "移入" : "原所在"}的${ownerLabel}已删除，已移入「${firstPage.title || "未命名"}」的未归类区`
      );
    }
    const globalUnfiled = (hasOwn(mergedLists, "globalUnfiled") ? mergedLists["globalUnfiled"] ?? [] : []).filter((nid) => isKept("node", nid));
    repairTreeStructure(pages, nodes, warnings, handledOrphans, globalUnfiled);
    for (const pg of pages) {
      const localPg = local.pages.find((p) => p.id === pg.id);
      const draftPg = draft.pages.find((p) => p.id === pg.id);
      const mergedPos = {};
      for (const nid of pg.unfiled) {
        const pos = (draftPg?.unfiledPos && hasOwn(draftPg.unfiledPos, nid) ? draftPg.unfiledPos[nid] : void 0) ?? (localPg?.unfiledPos && hasOwn(localPg.unfiledPos, nid) ? localPg.unfiledPos[nid] : void 0);
        if (pos) setOwn(mergedPos, nid, { x: pos.x, y: pos.y });
      }
      pg.unfiledPos = mergedPos;
    }
    const globalUnfiledPos = {};
    for (const nid of globalUnfiled) {
      const pos = (draft.globalUnfiledPos && hasOwn(draft.globalUnfiledPos, nid) ? draft.globalUnfiledPos[nid] : void 0) ?? (local.globalUnfiledPos && hasOwn(local.globalUnfiledPos, nid) ? local.globalUnfiledPos[nid] : void 0);
      if (pos) setOwn(globalUnfiledPos, nid, { x: pos.x, y: pos.y });
    }
    const usedAssets = /* @__PURE__ */ new Set();
    for (const nid of Object.keys(nodes)) {
      const node = nodes[nid];
      if (!node) continue;
      for (const m of node.media) {
        usedAssets.add(m.asset);
      }
    }
    for (const aid of Object.keys(assets)) {
      if (!usedAssets.has(aid)) {
        delete assets[aid];
      }
    }
    const droppedLinks = pruneLinksInDraft({ pages, nodes });
    if (droppedLinks > 0) {
      warnings.push(`有 ${droppedLinks} 个链接指向不存在的目标，已丢弃`);
    }
    const draftView = draft.viewState;
    const localView = local.viewState;
    const view = draftView?.view === "vertical" || draftView?.view === "horizontal" || draftView?.view === "fishbone" ? draftView.view : viewOrientation(localView?.view);
    const connector = connectorStyle(draftView?.connector ?? localView?.connector);
    const theme = nodeThemeId(draftView?.theme ?? localView?.theme);
    const firstPageId = pages[0].id;
    const activePage = draftView?.activePage && pages.some((p) => p.id === draftView.activePage) ? draftView.activePage : localView?.activePage && pages.some((p) => p.id === localView.activePage) ? localView.activePage : firstPageId;
    const collapsed = {};
    const sourceCollapsed = draftView?.collapsed ?? localView?.collapsed ?? {};
    for (const nid of Object.keys(sourceCollapsed)) {
      if (hasOwn(sourceCollapsed, nid) && sourceCollapsed[nid] === true && hasOwn(nodes, nid) && nodes[nid].children.length > 0) {
        setOwn(collapsed, nid, true);
      }
    }
    const validAxisIds = /* @__PURE__ */ new Set();
    for (const pg of pages) {
      for (const ax of pg.axes) {
        validAxisIds.add(ax.id);
      }
    }
    const favoriteAxes = [];
    const seenFav = /* @__PURE__ */ new Set();
    for (const list2 of [draftView?.favoriteAxes, localView?.favoriteAxes]) {
      if (!Array.isArray(list2)) continue;
      for (const id of list2) {
        if (typeof id === "string" && validAxisIds.has(id) && !seenFav.has(id)) {
          seenFav.add(id);
          favoriteAxes.push(id);
        }
      }
    }
    const viewState = {
      view,
      activePage,
      connector,
      collapsed,
      theme,
      favoriteAxes
    };
    const assembled = {
      format: FORMAT,
      version: VERSION,
      meta: {
        title: projectTitle,
        createdAt: local.meta.createdAt || draft.meta.createdAt || nowIso3,
        updatedAt: nowIso3
      },
      viewState,
      assets,
      pages,
      nodes,
      globalUnfiled,
      globalUnfiledPos
    };
    const checked = normalizeProject(assembled);
    return {
      project: checked.project,
      conflicts,
      changes,
      warnings: [...warnings, ...checked.warnings]
    };
  }
  function lineDiff2(localText, draftText) {
    const normA = String(localText ?? "").replace(/\r\n?/g, "\n");
    const normB = String(draftText ?? "").replace(/\r\n?/g, "\n");
    const parts = diffLines(normA, normB, { ignoreNewlineAtEof: true });
    const out = [];
    for (const part of parts) {
      if (!part.value) continue;
      const type = part.added ? "add" : part.removed ? "del" : "same";
      const raw = part.value.endsWith("\n") ? part.value.slice(0, -1) : part.value;
      const lines = raw.split("\n");
      for (const text of lines) {
        out.push({ type, text });
      }
    }
    return out;
  }

  // src/core/markdown/slug.ts
  var RESERVED_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
  var MAX_SAFE_NAME_LEN = 80;
  function slugify(title) {
    let s = String(title ?? "").trim().toLowerCase();
    s = s.replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "");
    s = s.replace(/\s+/g, "-");
    return s || "section";
  }
  function uniqueSlug(title, used) {
    const base = slugify(title);
    let slug = base;
    let n = 1;
    while (hasOwn(used, slug)) {
      slug = `${base}-${n}`;
      n++;
    }
    setOwn(used, slug, true);
    return slug;
  }
  function createSlugger() {
    const used = /* @__PURE__ */ new Set();
    return {
      next(title) {
        const base = slugify(title);
        let slug = base;
        let n = 1;
        while (used.has(slug)) {
          slug = `${base}-${n}`;
          n++;
        }
        used.add(slug);
        return slug;
      },
      has(slug) {
        return used.has(slug);
      },
      reset() {
        used.clear();
      }
    };
  }
  function safeMdName(name, fallback = "未命名") {
    const fb = fallback || "未命名";
    let s = String(name ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/[#%\[\](){}`]/g, "_").replace(/\s+/g, " ").replace(/^[ .]+|[ .]+$/g, "");
    if (!s) s = fb;
    if (RESERVED_WIN.test(s)) s = `_${s}`;
    return s.slice(0, MAX_SAFE_NAME_LEN).replace(/[ .]+$/g, "") || fb;
  }
  function dedupeMdName(base, ext2, used) {
    const isSet2 = used instanceof Set;
    const hasKey = (key) => isSet2 ? used.has(key) : hasOwn(used, key);
    const markKey = (key) => {
      if (isSet2) used.add(key);
      else setOwn(used, key, true);
    };
    let candidate = `${base}${ext2}`;
    let n = 2;
    while (hasKey(candidate.toLowerCase())) {
      candidate = `${base} (${n})${ext2}`;
      n++;
    }
    markKey(candidate.toLowerCase());
    return candidate;
  }
  function createNameDeduper() {
    const used = /* @__PURE__ */ new Set();
    return {
      next(base, ext2 = "") {
        return dedupeMdName(base, ext2, used);
      },
      has(candidate) {
        return used.has(candidate.toLowerCase());
      },
      reset() {
        used.clear();
      }
    };
  }

  // src/core/markdown/export.ts
  var MAX_EXPAND_ROUNDS = 300;
  var MAX_TRAVERSAL_STEPS3 = 2e5;
  function collectSelectedPages(project, selectedAxisIds, opts) {
    const wanted = new Set(selectedAxisIds);
    const explicit = new Set(opts?.explicitPageIds ?? []);
    const pages = [];
    let totalAxes = 0;
    for (const page of project.pages) {
      const isExplicit = explicit.has(page.id);
      const axes = page.axes.filter((axis) => wanted.has(axis.id) || isExplicit);
      if (axes.length === 0) continue;
      pages.push({ page, axes, explicit: isExplicit });
      totalAxes += axes.length;
    }
    let level = "project";
    if (pages.length === 1) {
      const first = pages[0];
      level = totalAxes === 1 && !first.explicit ? "timeline" : "page";
    }
    return { pages, level };
  }
  function findAxisRef(project, axisId) {
    for (const page of project.pages) {
      for (const axis of page.axes) {
        if (axis.id === axisId) return { page, axis };
      }
    }
    return null;
  }
  function describeNode(project, nodeId) {
    if (!hasOwn(project.nodes, nodeId)) {
      return {
        title: "已失效的节点",
        axisTitle: "",
        pageTitle: "",
        axisId: null,
        pageId: null,
        unfiled: false
      };
    }
    const targetNode = project.nodes[nodeId];
    for (const page of project.pages) {
      for (const axis of page.axes) {
        const stack = [];
        for (let i = axis.nodes.length - 1; i >= 0; i--) {
          const rid = axis.nodes[i];
          if (rid) stack.push(rid);
        }
        const seen = /* @__PURE__ */ new Set();
        let steps = 0;
        while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS3) {
          const id = stack.pop();
          if (seen.has(id)) continue;
          seen.add(id);
          if (id === nodeId) {
            return {
              title: targetNode.title || "未命名节点",
              axisTitle: axis.title || "未命名时间轴",
              pageTitle: page.title || "未命名页面",
              axisId: axis.id,
              pageId: page.id,
              unfiled: false
            };
          }
          const n = hasOwn(project.nodes, id) ? project.nodes[id] : void 0;
          if (!n) continue;
          for (let k = n.children.length - 1; k >= 0; k--) {
            const cid = n.children[k];
            if (cid) stack.push(cid);
          }
        }
      }
      const uStack = [];
      for (let i = page.unfiled.length - 1; i >= 0; i--) {
        const rid = page.unfiled[i];
        if (rid) uStack.push(rid);
      }
      const uSeen = /* @__PURE__ */ new Set();
      let uSteps = 0;
      while (uStack.length > 0 && uSteps++ < MAX_TRAVERSAL_STEPS3) {
        const id = uStack.pop();
        if (uSeen.has(id)) continue;
        uSeen.add(id);
        if (id === nodeId) {
          return {
            title: targetNode.title || "未命名节点",
            axisTitle: "",
            pageTitle: page.title || "未命名页面",
            axisId: null,
            pageId: page.id,
            unfiled: true
          };
        }
        const n = hasOwn(project.nodes, id) ? project.nodes[id] : void 0;
        if (!n) continue;
        for (let k = n.children.length - 1; k >= 0; k--) {
          const cid = n.children[k];
          if (cid) uStack.push(cid);
        }
      }
    }
    return {
      title: targetNode.title || "未命名节点",
      axisTitle: "",
      pageTitle: "",
      axisId: null,
      pageId: null,
      unfiled: false
    };
  }
  function defaultLabel(project, link2) {
    if (link2.label) return link2.label;
    if (link2.type === "web") {
      return String(link2.target || "").replace(/^https?:\/\//i, "").replace(/\/$/, "");
    }
    if (link2.type === "file") {
      return baseName(link2.target) || link2.target;
    }
    if (link2.type === "node") {
      const n = hasOwn(project.nodes, link2.target) ? project.nodes[link2.target] : void 0;
      return n ? n.title || "未命名节点" : "已失效的节点";
    }
    if (link2.type === "axis") {
      const fa = findAxisRef(project, link2.target);
      return fa ? fa.axis.title || "未命名时间轴" : "已失效的时间轴";
    }
    return link2.target || "";
  }
  function prepareExport(project, selectedAxisIds, opts) {
    const { pages: selectedPages, level } = collectSelectedPages(project, selectedAxisIds, opts);
    if (selectedPages.length === 0) {
      throw new Error("请至少选择一条时间轴");
    }
    const projectFolder = safeMdName(project.meta.title, "未命名项目");
    const pageFolderDeduper = createNameDeduper();
    const pages = [];
    const axisInfo = /* @__PURE__ */ new Map();
    const nodeInfo = /* @__PURE__ */ new Map();
    const allAxisIds = [];
    const orderedNodes = [];
    for (const entry of selectedPages) {
      const page = entry.page;
      const folder = pageFolderDeduper.next(safeMdName(page.title, "未命名页面"), "");
      const axisFileDeduper = createNameDeduper();
      const pageRef = {
        page,
        title: page.title || "未命名页面",
        folder,
        axes: [],
        explicit: entry.explicit
      };
      for (const axis of entry.axes) {
        const base = safeMdName(axis.title, "未命名时间轴");
        const file = axisFileDeduper.next(base, ".md");
        const relPath = level === "timeline" ? file : level === "page" ? `${folder}/${file}` : `${projectFolder}/${folder}/${file}`;
        const assetPrefix = level === "timeline" ? "assets/" : level === "page" ? `${folder}/assets/` : `${projectFolder}/${folder}/assets/`;
        const axisRef = {
          page,
          axis,
          pageId: page.id,
          axisId: axis.id,
          title: axis.title || "未命名时间轴",
          base,
          file,
          relPath,
          folder,
          assetPrefix
        };
        pageRef.axes.push(axisRef);
        axisInfo.set(axis.id, axisRef);
        allAxisIds.push(axis.id);
        const slugger = createSlugger();
        const seen = /* @__PURE__ */ new Set();
        const stack = [];
        for (let i = axis.nodes.length - 1; i >= 0; i--) {
          const rid = axis.nodes[i];
          if (rid) stack.push({ id: rid, depth: 1 });
        }
        let steps = 0;
        while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS3) {
          const item = stack.pop();
          if (seen.has(item.id) || !hasOwn(project.nodes, item.id)) continue;
          seen.add(item.id);
          const node = project.nodes[item.id];
          const slug = item.depth <= 6 ? slugger.next(node.title || "") : null;
          const ni = {
            nodeId: item.id,
            axisId: axis.id,
            pageId: page.id,
            depth: item.depth,
            slug,
            axisRef
          };
          nodeInfo.set(item.id, ni);
          orderedNodes.push({ node, info: ni });
          for (let c = node.children.length - 1; c >= 0; c--) {
            const cid = node.children[c];
            if (cid) stack.push({ id: cid, depth: item.depth + 1 });
          }
        }
      }
      pages.push(pageRef);
    }
    const allAxisIdSet = new Set(allAxisIds);
    const addAxisIdSet = /* @__PURE__ */ new Set();
    const addAxisIds = [];
    const warnings = [];
    const unresolvableWarnings = [];
    const pushAddAxisId = (id) => {
      if (id && !allAxisIdSet.has(id) && !addAxisIdSet.has(id)) {
        addAxisIdSet.add(id);
        addAxisIds.push(id);
      }
    };
    for (const { node, info: ni } of orderedNodes) {
      const sourceAxis = ni.axisRef;
      for (const link2 of node.links) {
        if (link2.type === "web" || link2.type === "file") continue;
        if (link2.type === "node") {
          if (!hasOwn(project.nodes, link2.target)) {
            const w = {
              kind: "broken-node",
              sourceNodeId: node.id,
              sourceAxisId: sourceAxis.axisId,
              sourcePageId: sourceAxis.pageId,
              sourceTitle: node.title || "未命名节点",
              sourceAxisTitle: sourceAxis.title,
              link: link2,
              targetTitle: "不存在的节点",
              targetAxisTitle: "",
              targetPageTitle: "",
              targetAxisId: null,
              resolvableByExpanding: false
            };
            warnings.push(w);
            unresolvableWarnings.push(w);
            continue;
          }
          const targetInfo = nodeInfo.get(link2.target);
          if (!targetInfo) {
            const d = describeNode(project, link2.target);
            const resolvable = Boolean(d.axisId && !d.unfiled);
            const w = {
              kind: "external-node",
              sourceNodeId: node.id,
              sourceAxisId: sourceAxis.axisId,
              sourcePageId: sourceAxis.pageId,
              sourceTitle: node.title || "未命名节点",
              sourceAxisTitle: sourceAxis.title,
              link: link2,
              targetNodeId: link2.target,
              targetTitle: d.title,
              targetAxisTitle: d.axisTitle,
              targetPageTitle: d.pageTitle,
              targetAxisId: d.axisId,
              targetPageId: d.pageId,
              targetUnfiled: d.unfiled,
              resolvableByExpanding: resolvable
            };
            warnings.push(w);
            if (resolvable) pushAddAxisId(d.axisId);
            else unresolvableWarnings.push(w);
          } else if (targetInfo.slug === null) {
            const dt = describeNode(project, link2.target);
            const w = {
              kind: "deep-target",
              sourceNodeId: node.id,
              sourceAxisId: sourceAxis.axisId,
              sourcePageId: sourceAxis.pageId,
              sourceTitle: node.title || "未命名节点",
              sourceAxisTitle: sourceAxis.title,
              link: link2,
              targetNodeId: link2.target,
              targetTitle: dt.title,
              targetAxisTitle: dt.axisTitle,
              targetPageTitle: dt.pageTitle,
              targetAxisId: dt.axisId,
              targetPageId: dt.pageId,
              resolvableByExpanding: false
            };
            warnings.push(w);
            unresolvableWarnings.push(w);
          }
        } else if (link2.type === "axis") {
          if (!axisInfo.has(link2.target)) {
            const fa = findAxisRef(project, link2.target);
            const resolvable = fa !== null;
            const targetAxisTitle = fa ? fa.axis.title || "未命名时间轴" : "不存在的时间轴";
            const w = {
              kind: "external-axis",
              sourceNodeId: node.id,
              sourceAxisId: sourceAxis.axisId,
              sourcePageId: sourceAxis.pageId,
              sourceTitle: node.title || "未命名节点",
              sourceAxisTitle: sourceAxis.title,
              link: link2,
              targetTitle: targetAxisTitle,
              targetAxisId: link2.target,
              targetAxisTitle,
              targetPageTitle: fa ? fa.page.title || "未命名页面" : "",
              targetPageId: fa ? fa.page.id : null,
              resolvableByExpanding: resolvable
            };
            warnings.push(w);
            if (resolvable) pushAddAxisId(link2.target);
            else unresolvableWarnings.push(w);
          }
        }
      }
    }
    return {
      level,
      projectFolder,
      pages,
      axisInfo,
      nodeInfo,
      axisIds: allAxisIds,
      selectedPageIds: pages.map((p) => p.page.id),
      warnings,
      addAxisIds,
      unresolvableWarnings
    };
  }
  function renderLink(project, link2, sourceAxisRef, prepared) {
    const label = defaultLabel(project, link2);
    const escapedLabel = escapeLinkText(label);
    if (link2.type === "web") {
      const url = normalizeWebTarget(link2.target);
      if (!url) {
        const reason2 = formatBrokenLinkReason({ kind: "empty-target" });
        return {
          invalid: true,
          text: formatBrokenLinkText(label, reason2),
          reason: reason2
        };
      }
      return { invalid: false, markdown: `[${escapedLabel}](${encodeWebDest(url)})` };
    }
    if (link2.type === "file") {
      const fileDest = isAbsoluteLocalPath(link2.target) ? toFileUrl(link2.target) : encodeDestPath(link2.target);
      return { invalid: false, markdown: `[${escapedLabel}](${fileDest})` };
    }
    if (link2.type === "axis") {
      const targetAxis = prepared.axisInfo.get(link2.target);
      if (targetAxis) {
        const rel = relativePath(sourceAxisRef.relPath, targetAxis.relPath);
        return { invalid: false, markdown: `[${escapedLabel}](${encodeDestPath(rel)})` };
      }
      const fa = findAxisRef(project, link2.target);
      const reason2 = formatBrokenLinkReason({
        kind: "external-axis",
        targetAxisTitle: fa ? fa.axis.title || "未命名时间轴" : "不存在",
        targetPageTitle: fa ? fa.page.title || "未命名页面" : void 0
      });
      return {
        invalid: true,
        text: formatBrokenLinkText(label, reason2),
        reason: reason2
      };
    }
    if (link2.type === "node") {
      const target = prepared.nodeInfo.get(link2.target);
      if (target && target.slug !== null) {
        const dest = target.axisId === sourceAxisRef.axisId ? `#${target.slug}` : `${encodeDestPath(relativePath(sourceAxisRef.relPath, target.axisRef.relPath))}#${target.slug}`;
        return { invalid: false, markdown: `[${escapedLabel}](${dest})` };
      }
      if (target) {
        const targetNode = hasOwn(project.nodes, link2.target) ? project.nodes[link2.target] : void 0;
        const reason3 = formatBrokenLinkReason({
          kind: "deep-target",
          targetTitle: targetNode?.title || "未命名节点",
          targetAxisTitle: target.axisRef.title
        });
        return {
          invalid: true,
          text: formatBrokenLinkText(label, reason3),
          reason: reason3
        };
      }
      if (!hasOwn(project.nodes, link2.target)) {
        const reason3 = formatBrokenLinkReason({ kind: "broken-node" });
        return {
          invalid: true,
          text: formatBrokenLinkText(label, reason3),
          reason: reason3
        };
      }
      const d = describeNode(project, link2.target);
      const reason2 = formatBrokenLinkReason({
        kind: "external-node",
        targetTitle: d.title,
        targetAxisTitle: d.axisTitle,
        targetPageTitle: d.pageTitle,
        targetUnfiled: d.unfiled
      });
      return {
        invalid: true,
        text: formatBrokenLinkText(label, reason2),
        reason: reason2
      };
    }
    const reason = formatBrokenLinkReason({ kind: "unknown-type" });
    return {
      invalid: true,
      text: formatBrokenLinkText(label, reason),
      reason
    };
  }
  function serializeAxisMd(project, axisRef, prepared, pageCtx, getAssetBytes) {
    const warnings = [];
    const lines = [];
    const seen = /* @__PURE__ */ new Set();
    let nodeCount = 0;
    let mediaCount = 0;
    const pushBlock = (text2) => {
      if (!text2) return;
      if (lines.length > 0) lines.push("");
      for (const ln of text2.split("\n")) {
        lines.push(ln);
      }
    };
    const buildMediaLines = (node) => {
      const out = [];
      for (const item of node.media) {
        const asset = hasOwn(project.assets, item.asset) ? project.assets[item.asset] : void 0;
        const caption = String(item.caption || "").replace(/\r?\n/g, " ").trim();
        if (!asset) {
          warnings.push(`节点「${node.title || "未命名节点"}」引用的素材记录已丢失`);
          out.push(`（媒体未导出：素材记录缺失${caption ? ` · ${caption}` : ""}）`);
          continue;
        }
        const bytes = getAssetBytes ? getAssetBytes(item.asset) : null;
        if (!bytes) {
          warnings.push(
            `节点「${node.title || "未命名节点"}」的媒体「${asset.name}」当前没有文件内容，只保留了占位文字`
          );
          out.push(`（媒体未导出：${asset.name}${caption ? ` · ${caption}` : ""}）`);
          continue;
        }
        const originalName = String(asset.name || item.asset || "media");
        const originalExt = ext(originalName);
        const originalStem = originalExt ? originalName.slice(0, -(originalExt.length + 1)) : originalName;
        const fname = dedupeMdName(
          safeMdName(originalStem, item.asset),
          `.${originalExt || "bin"}`,
          pageCtx.usedAssetNames
        );
        pageCtx.assets.push({
          name: `${pageCtx.assetPrefix}${fname}`,
          bytes
        });
        const rel = `assets/${encodeDestPath(fname)}`;
        const kind = mediaKind(asset.mime || guessMime(asset.name));
        const escCaption = escapeLinkText(caption);
        if (kind === "image") {
          out.push(`![${escCaption}](${rel})`);
        } else if (kind === "video") {
          out.push(`[${caption ? `视频：${escCaption}` : "视频"}](${rel})`);
        } else if (kind === "audio") {
          out.push(`[${caption ? `音频：${escCaption}` : "音频"}](${rel})`);
        } else {
          out.push(`[${escCaption || escapeLinkText(asset.name)}](${rel})`);
        }
      }
      return out;
    };
    const stack = [];
    for (let i = axisRef.axis.nodes.length - 1; i >= 0; i--) {
      const rid = axisRef.axis.nodes[i];
      if (rid) stack.push({ id: rid, depth: 1 });
    }
    let steps = 0;
    while (stack.length > 0 && steps++ < MAX_TRAVERSAL_STEPS3) {
      const frame = stack.pop();
      if (seen.has(frame.id) || !hasOwn(project.nodes, frame.id)) continue;
      seen.add(frame.id);
      const node = project.nodes[frame.id];
      nodeCount++;
      mediaCount += node.media.length;
      if (frame.depth > 6) {
        const parts = [];
        parts.push(renderDowngradedTitle(node.title || "未命名节点"));
        if (node.time && node.time.trim()) {
          parts.push(`时刻：${node.time.replace(/\r?\n/g, " ").trim()}`);
        }
        if (node.body && node.body.trim()) {
          parts.push(escapeMarkdownBody(node.body));
        }
        const downMedia = buildMediaLines(node);
        if (downMedia.length > 0) {
          parts.push(downMedia.join("\n\n"));
        }
        const downLinks = [];
        for (const link2 of node.links) {
          const r = renderLink(project, link2, axisRef, prepared);
          downLinks.push(r.invalid ? r.text ?? "" : `- ${r.markdown ?? ""}`);
        }
        if (downLinks.length > 0) {
          parts.push(downLinks.join("\n"));
        }
        pushBlock(parts.join("\n\n"));
      } else {
        const title = escapeHeadingTitle(node.title || "");
        const hashes = "#".repeat(frame.depth);
        pushBlock(title ? `${hashes} ${title}` : hashes);
        if (node.time && node.time.trim()) {
          pushBlock(`> 时刻：${node.time.replace(/\r?\n/g, " ").trim()}`);
        }
        if (node.body && node.body.trim()) {
          pushBlock(escapeMarkdownBody(node.body));
        }
        const media = buildMediaLines(node);
        if (media.length > 0) {
          pushBlock(`${MEDIA_LABEL}

${media.join("\n\n")}`);
        }
        const validLinks = [];
        const invalidLinks = [];
        for (const link2 of node.links) {
          const r = renderLink(project, link2, axisRef, prepared);
          if (r.invalid) invalidLinks.push(r.text ?? "");
          else validLinks.push(`- ${r.markdown ?? ""}`);
        }
        if (validLinks.length > 0) {
          pushBlock(`${LINK_LABEL}

${validLinks.join("\n")}`);
        }
        if (invalidLinks.length > 0) {
          pushBlock(invalidLinks.join("\n\n"));
        }
      }
      for (let c = node.children.length - 1; c >= 0; c--) {
        const cid = node.children[c];
        if (cid) stack.push({ id: cid, depth: frame.depth + 1 });
      }
    }
    let text = lines.join("\n");
    if (text) text += "\n";
    return { text, warnings, nodeCount, mediaCount };
  }
  function precheckMarkdownExport(project, selectedAxisIds, opts) {
    const prepared = prepareExport(project, selectedAxisIds, opts);
    return {
      level: prepared.level,
      axisIds: prepared.axisIds,
      pageIds: prepared.selectedPageIds,
      warnings: prepared.warnings,
      addAxisIds: prepared.addAxisIds,
      unresolvableWarnings: prepared.unresolvableWarnings
    };
  }
  function expandExportSelectionForLinks(project, selectedAxisIds, opts) {
    const currentSet = new Set(selectedAxisIds);
    const currentIds = Array.from(currentSet);
    const initialSet = new Set(currentIds);
    const addedAxisIds = [];
    let rounds = 0;
    let converged = false;
    let last = precheckMarkdownExport(project, currentIds, opts);
    while (rounds < MAX_EXPAND_ROUNDS) {
      rounds++;
      const toAdd = last.addAxisIds.filter((id) => !currentSet.has(id));
      if (toAdd.length === 0) {
        converged = true;
        break;
      }
      for (const id of toAdd) {
        currentSet.add(id);
        currentIds.push(id);
        if (!initialSet.has(id)) addedAxisIds.push(id);
      }
      last = precheckMarkdownExport(project, currentIds, opts);
    }
    return {
      axisIds: currentIds,
      addedAxisIds,
      rounds,
      converged,
      warnings: last.warnings,
      unresolvableWarnings: last.unresolvableWarnings
    };
  }
  function buildMarkdownExport(project, selectedAxisIds, getAssetBytes, opts) {
    const prepared = prepareExport(project, selectedAxisIds, opts);
    const encoder = new TextEncoder();
    const entries = [];
    const warnings = [...prepared.warnings];
    const notes = [];
    let nodeCount = 0;
    let mediaCount = 0;
    let singleMdText = "";
    let singleMdFileName = "";
    let hasMediaAsset = false;
    for (const pageRef of prepared.pages) {
      const pageCtx = {
        usedAssetNames: /* @__PURE__ */ new Set(),
        assets: [],
        assetPrefix: pageRef.axes[0]?.assetPrefix ?? ""
      };
      for (const axisRef of pageRef.axes) {
        const res = serializeAxisMd(project, axisRef, prepared, pageCtx, getAssetBytes);
        for (const w of res.warnings) warnings.push(w);
        nodeCount += res.nodeCount;
        mediaCount += res.mediaCount;
        if (!singleMdFileName) {
          singleMdFileName = axisRef.relPath;
          singleMdText = res.text;
        }
        entries.push({
          name: axisRef.relPath,
          bytes: encoder.encode(res.text)
        });
      }
      if (pageCtx.assets.length > 0) {
        hasMediaAsset = true;
        for (const a of pageCtx.assets) {
          entries.push(a);
        }
      }
      const unfiledCount = pageRef.page.unfiled.length;
      if (unfiledCount > 0) {
        notes.push(
          `页面《${pageRef.title}》有 ${unfiledCount} 个未归类节点，不属于任何时间轴，未导出`
        );
      }
    }
    const downgradedCount = prepared.warnings.length;
    if (downgradedCount > 0) {
      notes.push(`有 ${downgradedCount} 条链接已降级为失效链接文本`);
    }
    const stats = {
      pages: prepared.pages.length,
      axes: prepared.axisIds.length,
      nodes: nodeCount,
      media: mediaCount,
      files: entries.length,
      linksDowngraded: downgradedCount
    };
    if (prepared.level === "timeline" && !hasMediaAsset) {
      return {
        kind: "md",
        fileName: singleMdFileName,
        text: singleMdText,
        level: prepared.level,
        warnings,
        notes,
        stats
      };
    }
    const folderName = prepared.level === "timeline" ? prepared.pages[0].axes[0].base : prepared.level === "page" ? prepared.pages[0].folder : prepared.projectFolder;
    return {
      kind: "folder",
      folderName,
      entries,
      level: prepared.level,
      warnings,
      notes,
      stats
    };
  }
  async function exportMarkdown(project, selectedAxisIds, getAssetBytes, opts) {
    return buildMarkdownExport(project, selectedAxisIds, getAssetBytes, opts);
  }

  // node_modules/marked/lib/marked.esm.js
  function _getDefaults() {
    return {
      async: false,
      breaks: false,
      extensions: null,
      gfm: true,
      hooks: null,
      pedantic: false,
      renderer: null,
      silent: false,
      tokenizer: null,
      walkTokens: null
    };
  }
  var _defaults = _getDefaults();
  function changeDefaults(newDefaults) {
    _defaults = newDefaults;
  }
  var noopTest = { exec: () => null };
  function edit(regex, opt = "") {
    let source = typeof regex === "string" ? regex : regex.source;
    const obj = {
      replace: (name, val) => {
        let valSource = typeof val === "string" ? val : val.source;
        valSource = valSource.replace(other.caret, "$1");
        source = source.replace(name, valSource);
        return obj;
      },
      getRegex: () => {
        return new RegExp(source, opt);
      }
    };
    return obj;
  }
  var other = {
    codeRemoveIndent: /^(?: {1,4}| {0,3}\t)/gm,
    outputLinkReplace: /\\([\[\]])/g,
    indentCodeCompensation: /^(\s+)(?:```)/,
    beginningSpace: /^\s+/,
    endingHash: /#$/,
    startingSpaceChar: /^ /,
    endingSpaceChar: / $/,
    nonSpaceChar: /[^ ]/,
    newLineCharGlobal: /\n/g,
    tabCharGlobal: /\t/g,
    multipleSpaceGlobal: /\s+/g,
    blankLine: /^[ \t]*$/,
    doubleBlankLine: /\n[ \t]*\n[ \t]*$/,
    blockquoteStart: /^ {0,3}>/,
    blockquoteSetextReplace: /\n {0,3}((?:=+|-+) *)(?=\n|$)/g,
    blockquoteSetextReplace2: /^ {0,3}>[ \t]?/gm,
    listReplaceTabs: /^\t+/,
    listReplaceNesting: /^ {1,4}(?=( {4})*[^ ])/g,
    listIsTask: /^\[[ xX]\] /,
    listReplaceTask: /^\[[ xX]\] +/,
    anyLine: /\n.*\n/,
    hrefBrackets: /^<(.*)>$/,
    tableDelimiter: /[:|]/,
    tableAlignChars: /^\||\| *$/g,
    tableRowBlankLine: /\n[ \t]*$/,
    tableAlignRight: /^ *-+: *$/,
    tableAlignCenter: /^ *:-+: *$/,
    tableAlignLeft: /^ *:-+ *$/,
    startATag: /^<a /i,
    endATag: /^<\/a>/i,
    startPreScriptTag: /^<(pre|code|kbd|script)(\s|>)/i,
    endPreScriptTag: /^<\/(pre|code|kbd|script)(\s|>)/i,
    startAngleBracket: /^</,
    endAngleBracket: />$/,
    pedanticHrefTitle: /^([^'"]*[^\s])\s+(['"])(.*)\2/,
    unicodeAlphaNumeric: /[\p{L}\p{N}]/u,
    escapeTest: /[&<>"']/,
    escapeReplace: /[&<>"']/g,
    escapeTestNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/,
    escapeReplaceNoEncode: /[<>"']|&(?!(#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g,
    unescapeTest: /&(#(?:\d+)|(?:#x[0-9A-Fa-f]+)|(?:\w+));?/ig,
    caret: /(^|[^\[])\^/g,
    percentDecode: /%25/g,
    findPipe: /\|/g,
    splitPipe: / \|/,
    slashPipe: /\\\|/g,
    carriageReturn: /\r\n|\r/g,
    spaceLine: /^ +$/gm,
    notSpaceStart: /^\S*/,
    endingNewline: /\n$/,
    listItemRegex: (bull) => new RegExp(`^( {0,3}${bull})((?:[	 ][^\\n]*)?(?:\\n|$))`),
    nextBulletRegex: (indent) => new RegExp(`^ {0,${Math.min(3, indent - 1)}}(?:[*+-]|\\d{1,9}[.)])((?:[ 	][^\\n]*)?(?:\\n|$))`),
    hrRegex: (indent) => new RegExp(`^ {0,${Math.min(3, indent - 1)}}((?:- *){3,}|(?:_ *){3,}|(?:\\* *){3,})(?:\\n+|$)`),
    fencesBeginRegex: (indent) => new RegExp(`^ {0,${Math.min(3, indent - 1)}}(?:\`\`\`|~~~)`),
    headingBeginRegex: (indent) => new RegExp(`^ {0,${Math.min(3, indent - 1)}}#`),
    htmlBeginRegex: (indent) => new RegExp(`^ {0,${Math.min(3, indent - 1)}}<(?:[a-z].*>|!--)`, "i")
  };
  var newline = /^(?:[ \t]*(?:\n|$))+/;
  var blockCode = /^((?: {4}| {0,3}\t)[^\n]+(?:\n(?:[ \t]*(?:\n|$))*)?)+/;
  var fences = /^ {0,3}(`{3,}(?=[^`\n]*(?:\n|$))|~{3,})([^\n]*)(?:\n|$)(?:|([\s\S]*?)(?:\n|$))(?: {0,3}\1[~`]* *(?=\n|$)|$)/;
  var hr = /^ {0,3}((?:-[\t ]*){3,}|(?:_[ \t]*){3,}|(?:\*[ \t]*){3,})(?:\n+|$)/;
  var heading = /^ {0,3}(#{1,6})(?=\s|$)(.*)(?:\n+|$)/;
  var bullet = /(?:[*+-]|\d{1,9}[.)])/;
  var lheadingCore = /^(?!bull |blockCode|fences|blockquote|heading|html|table)((?:.|\n(?!\s*?\n|bull |blockCode|fences|blockquote|heading|html|table))+?)\n {0,3}(=+|-+) *(?:\n+|$)/;
  var lheading = edit(lheadingCore).replace(/bull/g, bullet).replace(/blockCode/g, /(?: {4}| {0,3}\t)/).replace(/fences/g, / {0,3}(?:`{3,}|~{3,})/).replace(/blockquote/g, / {0,3}>/).replace(/heading/g, / {0,3}#{1,6}/).replace(/html/g, / {0,3}<[^\n>]+>\n/).replace(/\|table/g, "").getRegex();
  var lheadingGfm = edit(lheadingCore).replace(/bull/g, bullet).replace(/blockCode/g, /(?: {4}| {0,3}\t)/).replace(/fences/g, / {0,3}(?:`{3,}|~{3,})/).replace(/blockquote/g, / {0,3}>/).replace(/heading/g, / {0,3}#{1,6}/).replace(/html/g, / {0,3}<[^\n>]+>\n/).replace(/table/g, / {0,3}\|?(?:[:\- ]*\|)+[\:\- ]*\n/).getRegex();
  var _paragraph = /^([^\n]+(?:\n(?!hr|heading|lheading|blockquote|fences|list|html|table| +\n)[^\n]+)*)/;
  var blockText = /^[^\n]+/;
  var _blockLabel = /(?!\s*\])(?:\\.|[^\[\]\\])+/;
  var def = edit(/^ {0,3}\[(label)\]: *(?:\n[ \t]*)?([^<\s][^\s]*|<.*?>)(?:(?: +(?:\n[ \t]*)?| *\n[ \t]*)(title))? *(?:\n+|$)/).replace("label", _blockLabel).replace("title", /(?:"(?:\\"?|[^"\\])*"|'[^'\n]*(?:\n[^'\n]+)*\n?'|\([^()]*\))/).getRegex();
  var list = edit(/^( {0,3}bull)([ \t][^\n]+?)?(?:\n|$)/).replace(/bull/g, bullet).getRegex();
  var _tag = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
  var _comment = /<!--(?:-?>|[\s\S]*?(?:-->|$))/;
  var html = edit(
    "^ {0,3}(?:<(script|pre|style|textarea)[\\s>][\\s\\S]*?(?:</\\1>[^\\n]*\\n+|$)|comment[^\\n]*(\\n+|$)|<\\?[\\s\\S]*?(?:\\?>\\n*|$)|<![A-Z][\\s\\S]*?(?:>\\n*|$)|<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>\\n*|$)|</?(tag)(?: +|\\n|/?>)[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|<(?!script|pre|style|textarea)([a-z][\\w-]*)(?:attribute)*? */?>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$)|</(?!script|pre|style|textarea)[a-z][\\w-]*\\s*>(?=[ \\t]*(?:\\n|$))[\\s\\S]*?(?:(?:\\n[ 	]*)+\\n|$))",
    "i"
  ).replace("comment", _comment).replace("tag", _tag).replace("attribute", / +[a-zA-Z:_][\w.:-]*(?: *= *"[^"\n]*"| *= *'[^'\n]*'| *= *[^\s"'=<>`]+)?/).getRegex();
  var paragraph = edit(_paragraph).replace("hr", hr).replace("heading", " {0,3}#{1,6}(?:\\s|$)").replace("|lheading", "").replace("|table", "").replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*\\n)|~{3,})[^\\n]*\\n").replace("list", " {0,3}(?:[*+-]|1[.)]) ").replace("html", "</?(?:tag)(?: +|\\n|/?>)|<(?:script|pre|style|textarea|!--)").replace("tag", _tag).getRegex();
  var blockquote = edit(/^( {0,3}> ?(paragraph|[^\n]*)(?:\n|$))+/).replace("paragraph", paragraph).getRegex();
  var blockNormal = {
    blockquote,
    code: blockCode,
    def,
    fences,
    heading,
    hr,
    html,
    lheading,
    list,
    newline,
    paragraph,
    table: noopTest,
    text: blockText
  };
  var gfmTable = edit(
    "^ *([^\\n ].*)\\n {0,3}((?:\\| *)?:?-+:? *(?:\\| *:?-+:? *)*(?:\\| *)?)(?:\\n((?:(?! *\\n|hr|heading|blockquote|code|fences|list|html).*(?:\\n|$))*)\\n*|$)"
  ).replace("hr", hr).replace("heading", " {0,3}#{1,6}(?:\\s|$)").replace("blockquote", " {0,3}>").replace("code", "(?: {4}| {0,3}	)[^\\n]").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*\\n)|~{3,})[^\\n]*\\n").replace("list", " {0,3}(?:[*+-]|1[.)]) ").replace("html", "</?(?:tag)(?: +|\\n|/?>)|<(?:script|pre|style|textarea|!--)").replace("tag", _tag).getRegex();
  var blockGfm = {
    ...blockNormal,
    lheading: lheadingGfm,
    table: gfmTable,
    paragraph: edit(_paragraph).replace("hr", hr).replace("heading", " {0,3}#{1,6}(?:\\s|$)").replace("|lheading", "").replace("table", gfmTable).replace("blockquote", " {0,3}>").replace("fences", " {0,3}(?:`{3,}(?=[^`\\n]*\\n)|~{3,})[^\\n]*\\n").replace("list", " {0,3}(?:[*+-]|1[.)]) ").replace("html", "</?(?:tag)(?: +|\\n|/?>)|<(?:script|pre|style|textarea|!--)").replace("tag", _tag).getRegex()
  };
  var blockPedantic = {
    ...blockNormal,
    html: edit(
      `^ *(?:comment *(?:\\n|\\s*$)|<(tag)[\\s\\S]+?</\\1> *(?:\\n{2,}|\\s*$)|<tag(?:"[^"]*"|'[^']*'|\\s[^'"/>\\s]*)*?/?> *(?:\\n{2,}|\\s*$))`
    ).replace("comment", _comment).replace(/tag/g, "(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b").getRegex(),
    def: /^ *\[([^\]]+)\]: *<?([^\s>]+)>?(?: +(["(][^\n]+[")]))? *(?:\n+|$)/,
    heading: /^(#{1,6})(.*)(?:\n+|$)/,
    fences: noopTest,
    // fences not supported
    lheading: /^(.+?)\n {0,3}(=+|-+) *(?:\n+|$)/,
    paragraph: edit(_paragraph).replace("hr", hr).replace("heading", " *#{1,6} *[^\n]").replace("lheading", lheading).replace("|table", "").replace("blockquote", " {0,3}>").replace("|fences", "").replace("|list", "").replace("|html", "").replace("|tag", "").getRegex()
  };
  var escape = /^\\([!"#$%&'()*+,\-./:;<=>?@\[\]\\^_`{|}~])/;
  var inlineCode = /^(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/;
  var br = /^( {2,}|\\)\n(?!\s*$)/;
  var inlineText = /^(`+|[^`])(?:(?= {2,}\n)|[\s\S]*?(?:(?=[\\<!\[`*_]|\b_|$)|[^ ](?= {2,}\n)))/;
  var _punctuation = /[\p{P}\p{S}]/u;
  var _punctuationOrSpace = /[\s\p{P}\p{S}]/u;
  var _notPunctuationOrSpace = /[^\s\p{P}\p{S}]/u;
  var punctuation = edit(/^((?![*_])punctSpace)/, "u").replace(/punctSpace/g, _punctuationOrSpace).getRegex();
  var _punctuationGfmStrongEm = /(?!~)[\p{P}\p{S}]/u;
  var _punctuationOrSpaceGfmStrongEm = /(?!~)[\s\p{P}\p{S}]/u;
  var _notPunctuationOrSpaceGfmStrongEm = /(?:[^\s\p{P}\p{S}]|~)/u;
  var blockSkip = /\[[^[\]]*?\]\((?:\\.|[^\\\(\)]|\((?:\\.|[^\\\(\)])*\))*\)|`[^`]*?`|<[^<>]*?>/g;
  var emStrongLDelimCore = /^(?:\*+(?:((?!\*)punct)|[^\s*]))|^_+(?:((?!_)punct)|([^\s_]))/;
  var emStrongLDelim = edit(emStrongLDelimCore, "u").replace(/punct/g, _punctuation).getRegex();
  var emStrongLDelimGfm = edit(emStrongLDelimCore, "u").replace(/punct/g, _punctuationGfmStrongEm).getRegex();
  var emStrongRDelimAstCore = "^[^_*]*?__[^_*]*?\\*[^_*]*?(?=__)|[^*]+(?=[^*])|(?!\\*)punct(\\*+)(?=[\\s]|$)|notPunctSpace(\\*+)(?!\\*)(?=punctSpace|$)|(?!\\*)punctSpace(\\*+)(?=notPunctSpace)|[\\s](\\*+)(?!\\*)(?=punct)|(?!\\*)punct(\\*+)(?!\\*)(?=punct)|notPunctSpace(\\*+)(?=notPunctSpace)";
  var emStrongRDelimAst = edit(emStrongRDelimAstCore, "gu").replace(/notPunctSpace/g, _notPunctuationOrSpace).replace(/punctSpace/g, _punctuationOrSpace).replace(/punct/g, _punctuation).getRegex();
  var emStrongRDelimAstGfm = edit(emStrongRDelimAstCore, "gu").replace(/notPunctSpace/g, _notPunctuationOrSpaceGfmStrongEm).replace(/punctSpace/g, _punctuationOrSpaceGfmStrongEm).replace(/punct/g, _punctuationGfmStrongEm).getRegex();
  var emStrongRDelimUnd = edit(
    "^[^_*]*?\\*\\*[^_*]*?_[^_*]*?(?=\\*\\*)|[^_]+(?=[^_])|(?!_)punct(_+)(?=[\\s]|$)|notPunctSpace(_+)(?!_)(?=punctSpace|$)|(?!_)punctSpace(_+)(?=notPunctSpace)|[\\s](_+)(?!_)(?=punct)|(?!_)punct(_+)(?!_)(?=punct)",
    "gu"
  ).replace(/notPunctSpace/g, _notPunctuationOrSpace).replace(/punctSpace/g, _punctuationOrSpace).replace(/punct/g, _punctuation).getRegex();
  var anyPunctuation = edit(/\\(punct)/, "gu").replace(/punct/g, _punctuation).getRegex();
  var autolink = edit(/^<(scheme:[^\s\x00-\x1f<>]*|email)>/).replace("scheme", /[a-zA-Z][a-zA-Z0-9+.-]{1,31}/).replace("email", /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/).getRegex();
  var _inlineComment = edit(_comment).replace("(?:-->|$)", "-->").getRegex();
  var tag = edit(
    "^comment|^</[a-zA-Z][\\w:-]*\\s*>|^<[a-zA-Z][\\w-]*(?:attribute)*?\\s*/?>|^<\\?[\\s\\S]*?\\?>|^<![a-zA-Z]+\\s[\\s\\S]*?>|^<!\\[CDATA\\[[\\s\\S]*?\\]\\]>"
  ).replace("comment", _inlineComment).replace("attribute", /\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?/).getRegex();
  var _inlineLabel = /(?:\[(?:\\.|[^\[\]\\])*\]|\\.|`[^`]*`|[^\[\]\\`])*?/;
  var link = edit(/^!?\[(label)\]\(\s*(href)(?:(?:[ \t]*(?:\n[ \t]*)?)(title))?\s*\)/).replace("label", _inlineLabel).replace("href", /<(?:\\.|[^\n<>\\])+>|[^ \t\n\x00-\x1f]*/).replace("title", /"(?:\\"?|[^"\\])*"|'(?:\\'?|[^'\\])*'|\((?:\\\)?|[^)\\])*\)/).getRegex();
  var reflink = edit(/^!?\[(label)\]\[(ref)\]/).replace("label", _inlineLabel).replace("ref", _blockLabel).getRegex();
  var nolink = edit(/^!?\[(ref)\](?:\[\])?/).replace("ref", _blockLabel).getRegex();
  var reflinkSearch = edit("reflink|nolink(?!\\()", "g").replace("reflink", reflink).replace("nolink", nolink).getRegex();
  var inlineNormal = {
    _backpedal: noopTest,
    // only used for GFM url
    anyPunctuation,
    autolink,
    blockSkip,
    br,
    code: inlineCode,
    del: noopTest,
    emStrongLDelim,
    emStrongRDelimAst,
    emStrongRDelimUnd,
    escape,
    link,
    nolink,
    punctuation,
    reflink,
    reflinkSearch,
    tag,
    text: inlineText,
    url: noopTest
  };
  var inlinePedantic = {
    ...inlineNormal,
    link: edit(/^!?\[(label)\]\((.*?)\)/).replace("label", _inlineLabel).getRegex(),
    reflink: edit(/^!?\[(label)\]\s*\[([^\]]*)\]/).replace("label", _inlineLabel).getRegex()
  };
  var inlineGfm = {
    ...inlineNormal,
    emStrongRDelimAst: emStrongRDelimAstGfm,
    emStrongLDelim: emStrongLDelimGfm,
    url: edit(/^((?:ftp|https?):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/, "i").replace("email", /[A-Za-z0-9._+-]+(@)[a-zA-Z0-9-_]+(?:\.[a-zA-Z0-9-_]*[a-zA-Z0-9])+(?![-_])/).getRegex(),
    _backpedal: /(?:[^?!.,:;*_'"~()&]+|\([^)]*\)|&(?![a-zA-Z0-9]+;$)|[?!.,:;*_'"~)]+(?!$))+/,
    del: /^(~~?)(?=[^\s~])((?:\\.|[^\\])*?(?:\\.|[^\s~\\]))\1(?=[^~]|$)/,
    text: /^([`~]+|[^`~])(?:(?= {2,}\n)|(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|https?:\/\/|ftp:\/\/|www\.|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)))/
  };
  var inlineBreaks = {
    ...inlineGfm,
    br: edit(br).replace("{2,}", "*").getRegex(),
    text: edit(inlineGfm.text).replace("\\b_", "\\b_| {2,}\\n").replace(/\{2,\}/g, "*").getRegex()
  };
  var block = {
    normal: blockNormal,
    gfm: blockGfm,
    pedantic: blockPedantic
  };
  var inline = {
    normal: inlineNormal,
    gfm: inlineGfm,
    breaks: inlineBreaks,
    pedantic: inlinePedantic
  };
  var escapeReplacements = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };
  var getEscapeReplacement = (ch) => escapeReplacements[ch];
  function escape2(html2, encode) {
    if (encode) {
      if (other.escapeTest.test(html2)) {
        return html2.replace(other.escapeReplace, getEscapeReplacement);
      }
    } else {
      if (other.escapeTestNoEncode.test(html2)) {
        return html2.replace(other.escapeReplaceNoEncode, getEscapeReplacement);
      }
    }
    return html2;
  }
  function cleanUrl(href) {
    try {
      href = encodeURI(href).replace(other.percentDecode, "%");
    } catch {
      return null;
    }
    return href;
  }
  function splitCells(tableRow, count) {
    const row = tableRow.replace(other.findPipe, (match, offset, str) => {
      let escaped = false;
      let curr = offset;
      while (--curr >= 0 && str[curr] === "\\") escaped = !escaped;
      if (escaped) {
        return "|";
      } else {
        return " |";
      }
    }), cells = row.split(other.splitPipe);
    let i = 0;
    if (!cells[0].trim()) {
      cells.shift();
    }
    if (cells.length > 0 && !cells.at(-1)?.trim()) {
      cells.pop();
    }
    if (count) {
      if (cells.length > count) {
        cells.splice(count);
      } else {
        while (cells.length < count) cells.push("");
      }
    }
    for (; i < cells.length; i++) {
      cells[i] = cells[i].trim().replace(other.slashPipe, "|");
    }
    return cells;
  }
  function rtrim(str, c, invert) {
    const l = str.length;
    if (l === 0) {
      return "";
    }
    let suffLen = 0;
    while (suffLen < l) {
      const currChar = str.charAt(l - suffLen - 1);
      if (currChar === c && !invert) {
        suffLen++;
      } else if (currChar !== c && invert) {
        suffLen++;
      } else {
        break;
      }
    }
    return str.slice(0, l - suffLen);
  }
  function findClosingBracket(str, b) {
    if (str.indexOf(b[1]) === -1) {
      return -1;
    }
    let level = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "\\") {
        i++;
      } else if (str[i] === b[0]) {
        level++;
      } else if (str[i] === b[1]) {
        level--;
        if (level < 0) {
          return i;
        }
      }
    }
    if (level > 0) {
      return -2;
    }
    return -1;
  }
  function outputLink(cap, link2, raw, lexer2, rules) {
    const href = link2.href;
    const title = link2.title || null;
    const text = cap[1].replace(rules.other.outputLinkReplace, "$1");
    lexer2.state.inLink = true;
    const token = {
      type: cap[0].charAt(0) === "!" ? "image" : "link",
      raw,
      href,
      title,
      text,
      tokens: lexer2.inlineTokens(text)
    };
    lexer2.state.inLink = false;
    return token;
  }
  function indentCodeCompensation(raw, text, rules) {
    const matchIndentToCode = raw.match(rules.other.indentCodeCompensation);
    if (matchIndentToCode === null) {
      return text;
    }
    const indentToCode = matchIndentToCode[1];
    return text.split("\n").map((node) => {
      const matchIndentInNode = node.match(rules.other.beginningSpace);
      if (matchIndentInNode === null) {
        return node;
      }
      const [indentInNode] = matchIndentInNode;
      if (indentInNode.length >= indentToCode.length) {
        return node.slice(indentToCode.length);
      }
      return node;
    }).join("\n");
  }
  var _Tokenizer = class {
    options;
    rules;
    // set by the lexer
    lexer;
    // set by the lexer
    constructor(options2) {
      this.options = options2 || _defaults;
    }
    space(src) {
      const cap = this.rules.block.newline.exec(src);
      if (cap && cap[0].length > 0) {
        return {
          type: "space",
          raw: cap[0]
        };
      }
    }
    code(src) {
      const cap = this.rules.block.code.exec(src);
      if (cap) {
        const text = cap[0].replace(this.rules.other.codeRemoveIndent, "");
        return {
          type: "code",
          raw: cap[0],
          codeBlockStyle: "indented",
          text: !this.options.pedantic ? rtrim(text, "\n") : text
        };
      }
    }
    fences(src) {
      const cap = this.rules.block.fences.exec(src);
      if (cap) {
        const raw = cap[0];
        const text = indentCodeCompensation(raw, cap[3] || "", this.rules);
        return {
          type: "code",
          raw,
          lang: cap[2] ? cap[2].trim().replace(this.rules.inline.anyPunctuation, "$1") : cap[2],
          text
        };
      }
    }
    heading(src) {
      const cap = this.rules.block.heading.exec(src);
      if (cap) {
        let text = cap[2].trim();
        if (this.rules.other.endingHash.test(text)) {
          const trimmed = rtrim(text, "#");
          if (this.options.pedantic) {
            text = trimmed.trim();
          } else if (!trimmed || this.rules.other.endingSpaceChar.test(trimmed)) {
            text = trimmed.trim();
          }
        }
        return {
          type: "heading",
          raw: cap[0],
          depth: cap[1].length,
          text,
          tokens: this.lexer.inline(text)
        };
      }
    }
    hr(src) {
      const cap = this.rules.block.hr.exec(src);
      if (cap) {
        return {
          type: "hr",
          raw: rtrim(cap[0], "\n")
        };
      }
    }
    blockquote(src) {
      const cap = this.rules.block.blockquote.exec(src);
      if (cap) {
        let lines = rtrim(cap[0], "\n").split("\n");
        let raw = "";
        let text = "";
        const tokens = [];
        while (lines.length > 0) {
          let inBlockquote = false;
          const currentLines = [];
          let i;
          for (i = 0; i < lines.length; i++) {
            if (this.rules.other.blockquoteStart.test(lines[i])) {
              currentLines.push(lines[i]);
              inBlockquote = true;
            } else if (!inBlockquote) {
              currentLines.push(lines[i]);
            } else {
              break;
            }
          }
          lines = lines.slice(i);
          const currentRaw = currentLines.join("\n");
          const currentText = currentRaw.replace(this.rules.other.blockquoteSetextReplace, "\n    $1").replace(this.rules.other.blockquoteSetextReplace2, "");
          raw = raw ? `${raw}
${currentRaw}` : currentRaw;
          text = text ? `${text}
${currentText}` : currentText;
          const top = this.lexer.state.top;
          this.lexer.state.top = true;
          this.lexer.blockTokens(currentText, tokens, true);
          this.lexer.state.top = top;
          if (lines.length === 0) {
            break;
          }
          const lastToken = tokens.at(-1);
          if (lastToken?.type === "code") {
            break;
          } else if (lastToken?.type === "blockquote") {
            const oldToken = lastToken;
            const newText = oldToken.raw + "\n" + lines.join("\n");
            const newToken = this.blockquote(newText);
            tokens[tokens.length - 1] = newToken;
            raw = raw.substring(0, raw.length - oldToken.raw.length) + newToken.raw;
            text = text.substring(0, text.length - oldToken.text.length) + newToken.text;
            break;
          } else if (lastToken?.type === "list") {
            const oldToken = lastToken;
            const newText = oldToken.raw + "\n" + lines.join("\n");
            const newToken = this.list(newText);
            tokens[tokens.length - 1] = newToken;
            raw = raw.substring(0, raw.length - lastToken.raw.length) + newToken.raw;
            text = text.substring(0, text.length - oldToken.raw.length) + newToken.raw;
            lines = newText.substring(tokens.at(-1).raw.length).split("\n");
            continue;
          }
        }
        return {
          type: "blockquote",
          raw,
          tokens,
          text
        };
      }
    }
    list(src) {
      let cap = this.rules.block.list.exec(src);
      if (cap) {
        let bull = cap[1].trim();
        const isordered = bull.length > 1;
        const list2 = {
          type: "list",
          raw: "",
          ordered: isordered,
          start: isordered ? +bull.slice(0, -1) : "",
          loose: false,
          items: []
        };
        bull = isordered ? `\\d{1,9}\\${bull.slice(-1)}` : `\\${bull}`;
        if (this.options.pedantic) {
          bull = isordered ? bull : "[*+-]";
        }
        const itemRegex = this.rules.other.listItemRegex(bull);
        let endsWithBlankLine = false;
        while (src) {
          let endEarly = false;
          let raw = "";
          let itemContents = "";
          if (!(cap = itemRegex.exec(src))) {
            break;
          }
          if (this.rules.block.hr.test(src)) {
            break;
          }
          raw = cap[0];
          src = src.substring(raw.length);
          let line = cap[2].split("\n", 1)[0].replace(this.rules.other.listReplaceTabs, (t) => " ".repeat(3 * t.length));
          let nextLine = src.split("\n", 1)[0];
          let blankLine = !line.trim();
          let indent = 0;
          if (this.options.pedantic) {
            indent = 2;
            itemContents = line.trimStart();
          } else if (blankLine) {
            indent = cap[1].length + 1;
          } else {
            indent = cap[2].search(this.rules.other.nonSpaceChar);
            indent = indent > 4 ? 1 : indent;
            itemContents = line.slice(indent);
            indent += cap[1].length;
          }
          if (blankLine && this.rules.other.blankLine.test(nextLine)) {
            raw += nextLine + "\n";
            src = src.substring(nextLine.length + 1);
            endEarly = true;
          }
          if (!endEarly) {
            const nextBulletRegex = this.rules.other.nextBulletRegex(indent);
            const hrRegex = this.rules.other.hrRegex(indent);
            const fencesBeginRegex = this.rules.other.fencesBeginRegex(indent);
            const headingBeginRegex = this.rules.other.headingBeginRegex(indent);
            const htmlBeginRegex = this.rules.other.htmlBeginRegex(indent);
            while (src) {
              const rawLine = src.split("\n", 1)[0];
              let nextLineWithoutTabs;
              nextLine = rawLine;
              if (this.options.pedantic) {
                nextLine = nextLine.replace(this.rules.other.listReplaceNesting, "  ");
                nextLineWithoutTabs = nextLine;
              } else {
                nextLineWithoutTabs = nextLine.replace(this.rules.other.tabCharGlobal, "    ");
              }
              if (fencesBeginRegex.test(nextLine)) {
                break;
              }
              if (headingBeginRegex.test(nextLine)) {
                break;
              }
              if (htmlBeginRegex.test(nextLine)) {
                break;
              }
              if (nextBulletRegex.test(nextLine)) {
                break;
              }
              if (hrRegex.test(nextLine)) {
                break;
              }
              if (nextLineWithoutTabs.search(this.rules.other.nonSpaceChar) >= indent || !nextLine.trim()) {
                itemContents += "\n" + nextLineWithoutTabs.slice(indent);
              } else {
                if (blankLine) {
                  break;
                }
                if (line.replace(this.rules.other.tabCharGlobal, "    ").search(this.rules.other.nonSpaceChar) >= 4) {
                  break;
                }
                if (fencesBeginRegex.test(line)) {
                  break;
                }
                if (headingBeginRegex.test(line)) {
                  break;
                }
                if (hrRegex.test(line)) {
                  break;
                }
                itemContents += "\n" + nextLine;
              }
              if (!blankLine && !nextLine.trim()) {
                blankLine = true;
              }
              raw += rawLine + "\n";
              src = src.substring(rawLine.length + 1);
              line = nextLineWithoutTabs.slice(indent);
            }
          }
          if (!list2.loose) {
            if (endsWithBlankLine) {
              list2.loose = true;
            } else if (this.rules.other.doubleBlankLine.test(raw)) {
              endsWithBlankLine = true;
            }
          }
          let istask = null;
          let ischecked;
          if (this.options.gfm) {
            istask = this.rules.other.listIsTask.exec(itemContents);
            if (istask) {
              ischecked = istask[0] !== "[ ] ";
              itemContents = itemContents.replace(this.rules.other.listReplaceTask, "");
            }
          }
          list2.items.push({
            type: "list_item",
            raw,
            task: !!istask,
            checked: ischecked,
            loose: false,
            text: itemContents,
            tokens: []
          });
          list2.raw += raw;
        }
        const lastItem = list2.items.at(-1);
        if (lastItem) {
          lastItem.raw = lastItem.raw.trimEnd();
          lastItem.text = lastItem.text.trimEnd();
        } else {
          return;
        }
        list2.raw = list2.raw.trimEnd();
        for (let i = 0; i < list2.items.length; i++) {
          this.lexer.state.top = false;
          list2.items[i].tokens = this.lexer.blockTokens(list2.items[i].text, []);
          if (!list2.loose) {
            const spacers = list2.items[i].tokens.filter((t) => t.type === "space");
            const hasMultipleLineBreaks = spacers.length > 0 && spacers.some((t) => this.rules.other.anyLine.test(t.raw));
            list2.loose = hasMultipleLineBreaks;
          }
        }
        if (list2.loose) {
          for (let i = 0; i < list2.items.length; i++) {
            list2.items[i].loose = true;
          }
        }
        return list2;
      }
    }
    html(src) {
      const cap = this.rules.block.html.exec(src);
      if (cap) {
        const token = {
          type: "html",
          block: true,
          raw: cap[0],
          pre: cap[1] === "pre" || cap[1] === "script" || cap[1] === "style",
          text: cap[0]
        };
        return token;
      }
    }
    def(src) {
      const cap = this.rules.block.def.exec(src);
      if (cap) {
        const tag2 = cap[1].toLowerCase().replace(this.rules.other.multipleSpaceGlobal, " ");
        const href = cap[2] ? cap[2].replace(this.rules.other.hrefBrackets, "$1").replace(this.rules.inline.anyPunctuation, "$1") : "";
        const title = cap[3] ? cap[3].substring(1, cap[3].length - 1).replace(this.rules.inline.anyPunctuation, "$1") : cap[3];
        return {
          type: "def",
          tag: tag2,
          raw: cap[0],
          href,
          title
        };
      }
    }
    table(src) {
      const cap = this.rules.block.table.exec(src);
      if (!cap) {
        return;
      }
      if (!this.rules.other.tableDelimiter.test(cap[2])) {
        return;
      }
      const headers = splitCells(cap[1]);
      const aligns = cap[2].replace(this.rules.other.tableAlignChars, "").split("|");
      const rows = cap[3]?.trim() ? cap[3].replace(this.rules.other.tableRowBlankLine, "").split("\n") : [];
      const item = {
        type: "table",
        raw: cap[0],
        header: [],
        align: [],
        rows: []
      };
      if (headers.length !== aligns.length) {
        return;
      }
      for (const align of aligns) {
        if (this.rules.other.tableAlignRight.test(align)) {
          item.align.push("right");
        } else if (this.rules.other.tableAlignCenter.test(align)) {
          item.align.push("center");
        } else if (this.rules.other.tableAlignLeft.test(align)) {
          item.align.push("left");
        } else {
          item.align.push(null);
        }
      }
      for (let i = 0; i < headers.length; i++) {
        item.header.push({
          text: headers[i],
          tokens: this.lexer.inline(headers[i]),
          header: true,
          align: item.align[i]
        });
      }
      for (const row of rows) {
        item.rows.push(splitCells(row, item.header.length).map((cell, i) => {
          return {
            text: cell,
            tokens: this.lexer.inline(cell),
            header: false,
            align: item.align[i]
          };
        }));
      }
      return item;
    }
    lheading(src) {
      const cap = this.rules.block.lheading.exec(src);
      if (cap) {
        return {
          type: "heading",
          raw: cap[0],
          depth: cap[2].charAt(0) === "=" ? 1 : 2,
          text: cap[1],
          tokens: this.lexer.inline(cap[1])
        };
      }
    }
    paragraph(src) {
      const cap = this.rules.block.paragraph.exec(src);
      if (cap) {
        const text = cap[1].charAt(cap[1].length - 1) === "\n" ? cap[1].slice(0, -1) : cap[1];
        return {
          type: "paragraph",
          raw: cap[0],
          text,
          tokens: this.lexer.inline(text)
        };
      }
    }
    text(src) {
      const cap = this.rules.block.text.exec(src);
      if (cap) {
        return {
          type: "text",
          raw: cap[0],
          text: cap[0],
          tokens: this.lexer.inline(cap[0])
        };
      }
    }
    escape(src) {
      const cap = this.rules.inline.escape.exec(src);
      if (cap) {
        return {
          type: "escape",
          raw: cap[0],
          text: cap[1]
        };
      }
    }
    tag(src) {
      const cap = this.rules.inline.tag.exec(src);
      if (cap) {
        if (!this.lexer.state.inLink && this.rules.other.startATag.test(cap[0])) {
          this.lexer.state.inLink = true;
        } else if (this.lexer.state.inLink && this.rules.other.endATag.test(cap[0])) {
          this.lexer.state.inLink = false;
        }
        if (!this.lexer.state.inRawBlock && this.rules.other.startPreScriptTag.test(cap[0])) {
          this.lexer.state.inRawBlock = true;
        } else if (this.lexer.state.inRawBlock && this.rules.other.endPreScriptTag.test(cap[0])) {
          this.lexer.state.inRawBlock = false;
        }
        return {
          type: "html",
          raw: cap[0],
          inLink: this.lexer.state.inLink,
          inRawBlock: this.lexer.state.inRawBlock,
          block: false,
          text: cap[0]
        };
      }
    }
    link(src) {
      const cap = this.rules.inline.link.exec(src);
      if (cap) {
        const trimmedUrl = cap[2].trim();
        if (!this.options.pedantic && this.rules.other.startAngleBracket.test(trimmedUrl)) {
          if (!this.rules.other.endAngleBracket.test(trimmedUrl)) {
            return;
          }
          const rtrimSlash = rtrim(trimmedUrl.slice(0, -1), "\\");
          if ((trimmedUrl.length - rtrimSlash.length) % 2 === 0) {
            return;
          }
        } else {
          const lastParenIndex = findClosingBracket(cap[2], "()");
          if (lastParenIndex === -2) {
            return;
          }
          if (lastParenIndex > -1) {
            const start = cap[0].indexOf("!") === 0 ? 5 : 4;
            const linkLen = start + cap[1].length + lastParenIndex;
            cap[2] = cap[2].substring(0, lastParenIndex);
            cap[0] = cap[0].substring(0, linkLen).trim();
            cap[3] = "";
          }
        }
        let href = cap[2];
        let title = "";
        if (this.options.pedantic) {
          const link2 = this.rules.other.pedanticHrefTitle.exec(href);
          if (link2) {
            href = link2[1];
            title = link2[3];
          }
        } else {
          title = cap[3] ? cap[3].slice(1, -1) : "";
        }
        href = href.trim();
        if (this.rules.other.startAngleBracket.test(href)) {
          if (this.options.pedantic && !this.rules.other.endAngleBracket.test(trimmedUrl)) {
            href = href.slice(1);
          } else {
            href = href.slice(1, -1);
          }
        }
        return outputLink(cap, {
          href: href ? href.replace(this.rules.inline.anyPunctuation, "$1") : href,
          title: title ? title.replace(this.rules.inline.anyPunctuation, "$1") : title
        }, cap[0], this.lexer, this.rules);
      }
    }
    reflink(src, links) {
      let cap;
      if ((cap = this.rules.inline.reflink.exec(src)) || (cap = this.rules.inline.nolink.exec(src))) {
        const linkString = (cap[2] || cap[1]).replace(this.rules.other.multipleSpaceGlobal, " ");
        const link2 = links[linkString.toLowerCase()];
        if (!link2) {
          const text = cap[0].charAt(0);
          return {
            type: "text",
            raw: text,
            text
          };
        }
        return outputLink(cap, link2, cap[0], this.lexer, this.rules);
      }
    }
    emStrong(src, maskedSrc, prevChar = "") {
      let match = this.rules.inline.emStrongLDelim.exec(src);
      if (!match) return;
      if (match[3] && prevChar.match(this.rules.other.unicodeAlphaNumeric)) return;
      const nextChar = match[1] || match[2] || "";
      if (!nextChar || !prevChar || this.rules.inline.punctuation.exec(prevChar)) {
        const lLength = [...match[0]].length - 1;
        let rDelim, rLength, delimTotal = lLength, midDelimTotal = 0;
        const endReg = match[0][0] === "*" ? this.rules.inline.emStrongRDelimAst : this.rules.inline.emStrongRDelimUnd;
        endReg.lastIndex = 0;
        maskedSrc = maskedSrc.slice(-1 * src.length + lLength);
        while ((match = endReg.exec(maskedSrc)) != null) {
          rDelim = match[1] || match[2] || match[3] || match[4] || match[5] || match[6];
          if (!rDelim) continue;
          rLength = [...rDelim].length;
          if (match[3] || match[4]) {
            delimTotal += rLength;
            continue;
          } else if (match[5] || match[6]) {
            if (lLength % 3 && !((lLength + rLength) % 3)) {
              midDelimTotal += rLength;
              continue;
            }
          }
          delimTotal -= rLength;
          if (delimTotal > 0) continue;
          rLength = Math.min(rLength, rLength + delimTotal + midDelimTotal);
          const lastCharLength = [...match[0]][0].length;
          const raw = src.slice(0, lLength + match.index + lastCharLength + rLength);
          if (Math.min(lLength, rLength) % 2) {
            const text2 = raw.slice(1, -1);
            return {
              type: "em",
              raw,
              text: text2,
              tokens: this.lexer.inlineTokens(text2)
            };
          }
          const text = raw.slice(2, -2);
          return {
            type: "strong",
            raw,
            text,
            tokens: this.lexer.inlineTokens(text)
          };
        }
      }
    }
    codespan(src) {
      const cap = this.rules.inline.code.exec(src);
      if (cap) {
        let text = cap[2].replace(this.rules.other.newLineCharGlobal, " ");
        const hasNonSpaceChars = this.rules.other.nonSpaceChar.test(text);
        const hasSpaceCharsOnBothEnds = this.rules.other.startingSpaceChar.test(text) && this.rules.other.endingSpaceChar.test(text);
        if (hasNonSpaceChars && hasSpaceCharsOnBothEnds) {
          text = text.substring(1, text.length - 1);
        }
        return {
          type: "codespan",
          raw: cap[0],
          text
        };
      }
    }
    br(src) {
      const cap = this.rules.inline.br.exec(src);
      if (cap) {
        return {
          type: "br",
          raw: cap[0]
        };
      }
    }
    del(src) {
      const cap = this.rules.inline.del.exec(src);
      if (cap) {
        return {
          type: "del",
          raw: cap[0],
          text: cap[2],
          tokens: this.lexer.inlineTokens(cap[2])
        };
      }
    }
    autolink(src) {
      const cap = this.rules.inline.autolink.exec(src);
      if (cap) {
        let text, href;
        if (cap[2] === "@") {
          text = cap[1];
          href = "mailto:" + text;
        } else {
          text = cap[1];
          href = text;
        }
        return {
          type: "link",
          raw: cap[0],
          text,
          href,
          tokens: [
            {
              type: "text",
              raw: text,
              text
            }
          ]
        };
      }
    }
    url(src) {
      let cap;
      if (cap = this.rules.inline.url.exec(src)) {
        let text, href;
        if (cap[2] === "@") {
          text = cap[0];
          href = "mailto:" + text;
        } else {
          let prevCapZero;
          do {
            prevCapZero = cap[0];
            cap[0] = this.rules.inline._backpedal.exec(cap[0])?.[0] ?? "";
          } while (prevCapZero !== cap[0]);
          text = cap[0];
          if (cap[1] === "www.") {
            href = "http://" + cap[0];
          } else {
            href = cap[0];
          }
        }
        return {
          type: "link",
          raw: cap[0],
          text,
          href,
          tokens: [
            {
              type: "text",
              raw: text,
              text
            }
          ]
        };
      }
    }
    inlineText(src) {
      const cap = this.rules.inline.text.exec(src);
      if (cap) {
        const escaped = this.lexer.state.inRawBlock;
        return {
          type: "text",
          raw: cap[0],
          text: cap[0],
          escaped
        };
      }
    }
  };
  var _Lexer = class __Lexer {
    tokens;
    options;
    state;
    tokenizer;
    inlineQueue;
    constructor(options2) {
      this.tokens = [];
      this.tokens.links = /* @__PURE__ */ Object.create(null);
      this.options = options2 || _defaults;
      this.options.tokenizer = this.options.tokenizer || new _Tokenizer();
      this.tokenizer = this.options.tokenizer;
      this.tokenizer.options = this.options;
      this.tokenizer.lexer = this;
      this.inlineQueue = [];
      this.state = {
        inLink: false,
        inRawBlock: false,
        top: true
      };
      const rules = {
        other,
        block: block.normal,
        inline: inline.normal
      };
      if (this.options.pedantic) {
        rules.block = block.pedantic;
        rules.inline = inline.pedantic;
      } else if (this.options.gfm) {
        rules.block = block.gfm;
        if (this.options.breaks) {
          rules.inline = inline.breaks;
        } else {
          rules.inline = inline.gfm;
        }
      }
      this.tokenizer.rules = rules;
    }
    /**
     * Expose Rules
     */
    static get rules() {
      return {
        block,
        inline
      };
    }
    /**
     * Static Lex Method
     */
    static lex(src, options2) {
      const lexer2 = new __Lexer(options2);
      return lexer2.lex(src);
    }
    /**
     * Static Lex Inline Method
     */
    static lexInline(src, options2) {
      const lexer2 = new __Lexer(options2);
      return lexer2.inlineTokens(src);
    }
    /**
     * Preprocessing
     */
    lex(src) {
      src = src.replace(other.carriageReturn, "\n");
      this.blockTokens(src, this.tokens);
      for (let i = 0; i < this.inlineQueue.length; i++) {
        const next = this.inlineQueue[i];
        this.inlineTokens(next.src, next.tokens);
      }
      this.inlineQueue = [];
      return this.tokens;
    }
    blockTokens(src, tokens = [], lastParagraphClipped = false) {
      if (this.options.pedantic) {
        src = src.replace(other.tabCharGlobal, "    ").replace(other.spaceLine, "");
      }
      while (src) {
        let token;
        if (this.options.extensions?.block?.some((extTokenizer) => {
          if (token = extTokenizer.call({ lexer: this }, src, tokens)) {
            src = src.substring(token.raw.length);
            tokens.push(token);
            return true;
          }
          return false;
        })) {
          continue;
        }
        if (token = this.tokenizer.space(src)) {
          src = src.substring(token.raw.length);
          const lastToken = tokens.at(-1);
          if (token.raw.length === 1 && lastToken !== void 0) {
            lastToken.raw += "\n";
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.code(src)) {
          src = src.substring(token.raw.length);
          const lastToken = tokens.at(-1);
          if (lastToken?.type === "paragraph" || lastToken?.type === "text") {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.text;
            this.inlineQueue.at(-1).src = lastToken.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.fences(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.heading(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.hr(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.blockquote(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.list(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.html(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.def(src)) {
          src = src.substring(token.raw.length);
          const lastToken = tokens.at(-1);
          if (lastToken?.type === "paragraph" || lastToken?.type === "text") {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.raw;
            this.inlineQueue.at(-1).src = lastToken.text;
          } else if (!this.tokens.links[token.tag]) {
            this.tokens.links[token.tag] = {
              href: token.href,
              title: token.title
            };
          }
          continue;
        }
        if (token = this.tokenizer.table(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.lheading(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        let cutSrc = src;
        if (this.options.extensions?.startBlock) {
          let startIndex = Infinity;
          const tempSrc = src.slice(1);
          let tempStart;
          this.options.extensions.startBlock.forEach((getStartIndex) => {
            tempStart = getStartIndex.call({ lexer: this }, tempSrc);
            if (typeof tempStart === "number" && tempStart >= 0) {
              startIndex = Math.min(startIndex, tempStart);
            }
          });
          if (startIndex < Infinity && startIndex >= 0) {
            cutSrc = src.substring(0, startIndex + 1);
          }
        }
        if (this.state.top && (token = this.tokenizer.paragraph(cutSrc))) {
          const lastToken = tokens.at(-1);
          if (lastParagraphClipped && lastToken?.type === "paragraph") {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.text;
            this.inlineQueue.pop();
            this.inlineQueue.at(-1).src = lastToken.text;
          } else {
            tokens.push(token);
          }
          lastParagraphClipped = cutSrc.length !== src.length;
          src = src.substring(token.raw.length);
          continue;
        }
        if (token = this.tokenizer.text(src)) {
          src = src.substring(token.raw.length);
          const lastToken = tokens.at(-1);
          if (lastToken?.type === "text") {
            lastToken.raw += "\n" + token.raw;
            lastToken.text += "\n" + token.text;
            this.inlineQueue.pop();
            this.inlineQueue.at(-1).src = lastToken.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (src) {
          const errMsg = "Infinite loop on byte: " + src.charCodeAt(0);
          if (this.options.silent) {
            console.error(errMsg);
            break;
          } else {
            throw new Error(errMsg);
          }
        }
      }
      this.state.top = true;
      return tokens;
    }
    inline(src, tokens = []) {
      this.inlineQueue.push({ src, tokens });
      return tokens;
    }
    /**
     * Lexing/Compiling
     */
    inlineTokens(src, tokens = []) {
      let maskedSrc = src;
      let match = null;
      if (this.tokens.links) {
        const links = Object.keys(this.tokens.links);
        if (links.length > 0) {
          while ((match = this.tokenizer.rules.inline.reflinkSearch.exec(maskedSrc)) != null) {
            if (links.includes(match[0].slice(match[0].lastIndexOf("[") + 1, -1))) {
              maskedSrc = maskedSrc.slice(0, match.index) + "[" + "a".repeat(match[0].length - 2) + "]" + maskedSrc.slice(this.tokenizer.rules.inline.reflinkSearch.lastIndex);
            }
          }
        }
      }
      while ((match = this.tokenizer.rules.inline.anyPunctuation.exec(maskedSrc)) != null) {
        maskedSrc = maskedSrc.slice(0, match.index) + "++" + maskedSrc.slice(this.tokenizer.rules.inline.anyPunctuation.lastIndex);
      }
      while ((match = this.tokenizer.rules.inline.blockSkip.exec(maskedSrc)) != null) {
        maskedSrc = maskedSrc.slice(0, match.index) + "[" + "a".repeat(match[0].length - 2) + "]" + maskedSrc.slice(this.tokenizer.rules.inline.blockSkip.lastIndex);
      }
      let keepPrevChar = false;
      let prevChar = "";
      while (src) {
        if (!keepPrevChar) {
          prevChar = "";
        }
        keepPrevChar = false;
        let token;
        if (this.options.extensions?.inline?.some((extTokenizer) => {
          if (token = extTokenizer.call({ lexer: this }, src, tokens)) {
            src = src.substring(token.raw.length);
            tokens.push(token);
            return true;
          }
          return false;
        })) {
          continue;
        }
        if (token = this.tokenizer.escape(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.tag(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.link(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.reflink(src, this.tokens.links)) {
          src = src.substring(token.raw.length);
          const lastToken = tokens.at(-1);
          if (token.type === "text" && lastToken?.type === "text") {
            lastToken.raw += token.raw;
            lastToken.text += token.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (token = this.tokenizer.emStrong(src, maskedSrc, prevChar)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.codespan(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.br(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.del(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (token = this.tokenizer.autolink(src)) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        if (!this.state.inLink && (token = this.tokenizer.url(src))) {
          src = src.substring(token.raw.length);
          tokens.push(token);
          continue;
        }
        let cutSrc = src;
        if (this.options.extensions?.startInline) {
          let startIndex = Infinity;
          const tempSrc = src.slice(1);
          let tempStart;
          this.options.extensions.startInline.forEach((getStartIndex) => {
            tempStart = getStartIndex.call({ lexer: this }, tempSrc);
            if (typeof tempStart === "number" && tempStart >= 0) {
              startIndex = Math.min(startIndex, tempStart);
            }
          });
          if (startIndex < Infinity && startIndex >= 0) {
            cutSrc = src.substring(0, startIndex + 1);
          }
        }
        if (token = this.tokenizer.inlineText(cutSrc)) {
          src = src.substring(token.raw.length);
          if (token.raw.slice(-1) !== "_") {
            prevChar = token.raw.slice(-1);
          }
          keepPrevChar = true;
          const lastToken = tokens.at(-1);
          if (lastToken?.type === "text") {
            lastToken.raw += token.raw;
            lastToken.text += token.text;
          } else {
            tokens.push(token);
          }
          continue;
        }
        if (src) {
          const errMsg = "Infinite loop on byte: " + src.charCodeAt(0);
          if (this.options.silent) {
            console.error(errMsg);
            break;
          } else {
            throw new Error(errMsg);
          }
        }
      }
      return tokens;
    }
  };
  var _Renderer = class {
    options;
    parser;
    // set by the parser
    constructor(options2) {
      this.options = options2 || _defaults;
    }
    space(token) {
      return "";
    }
    code({ text, lang, escaped }) {
      const langString = (lang || "").match(other.notSpaceStart)?.[0];
      const code = text.replace(other.endingNewline, "") + "\n";
      if (!langString) {
        return "<pre><code>" + (escaped ? code : escape2(code, true)) + "</code></pre>\n";
      }
      return '<pre><code class="language-' + escape2(langString) + '">' + (escaped ? code : escape2(code, true)) + "</code></pre>\n";
    }
    blockquote({ tokens }) {
      const body = this.parser.parse(tokens);
      return `<blockquote>
${body}</blockquote>
`;
    }
    html({ text }) {
      return text;
    }
    heading({ tokens, depth }) {
      return `<h${depth}>${this.parser.parseInline(tokens)}</h${depth}>
`;
    }
    hr(token) {
      return "<hr>\n";
    }
    list(token) {
      const ordered = token.ordered;
      const start = token.start;
      let body = "";
      for (let j = 0; j < token.items.length; j++) {
        const item = token.items[j];
        body += this.listitem(item);
      }
      const type = ordered ? "ol" : "ul";
      const startAttr = ordered && start !== 1 ? ' start="' + start + '"' : "";
      return "<" + type + startAttr + ">\n" + body + "</" + type + ">\n";
    }
    listitem(item) {
      let itemBody = "";
      if (item.task) {
        const checkbox = this.checkbox({ checked: !!item.checked });
        if (item.loose) {
          if (item.tokens[0]?.type === "paragraph") {
            item.tokens[0].text = checkbox + " " + item.tokens[0].text;
            if (item.tokens[0].tokens && item.tokens[0].tokens.length > 0 && item.tokens[0].tokens[0].type === "text") {
              item.tokens[0].tokens[0].text = checkbox + " " + escape2(item.tokens[0].tokens[0].text);
              item.tokens[0].tokens[0].escaped = true;
            }
          } else {
            item.tokens.unshift({
              type: "text",
              raw: checkbox + " ",
              text: checkbox + " ",
              escaped: true
            });
          }
        } else {
          itemBody += checkbox + " ";
        }
      }
      itemBody += this.parser.parse(item.tokens, !!item.loose);
      return `<li>${itemBody}</li>
`;
    }
    checkbox({ checked }) {
      return "<input " + (checked ? 'checked="" ' : "") + 'disabled="" type="checkbox">';
    }
    paragraph({ tokens }) {
      return `<p>${this.parser.parseInline(tokens)}</p>
`;
    }
    table(token) {
      let header = "";
      let cell = "";
      for (let j = 0; j < token.header.length; j++) {
        cell += this.tablecell(token.header[j]);
      }
      header += this.tablerow({ text: cell });
      let body = "";
      for (let j = 0; j < token.rows.length; j++) {
        const row = token.rows[j];
        cell = "";
        for (let k = 0; k < row.length; k++) {
          cell += this.tablecell(row[k]);
        }
        body += this.tablerow({ text: cell });
      }
      if (body) body = `<tbody>${body}</tbody>`;
      return "<table>\n<thead>\n" + header + "</thead>\n" + body + "</table>\n";
    }
    tablerow({ text }) {
      return `<tr>
${text}</tr>
`;
    }
    tablecell(token) {
      const content = this.parser.parseInline(token.tokens);
      const type = token.header ? "th" : "td";
      const tag2 = token.align ? `<${type} align="${token.align}">` : `<${type}>`;
      return tag2 + content + `</${type}>
`;
    }
    /**
     * span level renderer
     */
    strong({ tokens }) {
      return `<strong>${this.parser.parseInline(tokens)}</strong>`;
    }
    em({ tokens }) {
      return `<em>${this.parser.parseInline(tokens)}</em>`;
    }
    codespan({ text }) {
      return `<code>${escape2(text, true)}</code>`;
    }
    br(token) {
      return "<br>";
    }
    del({ tokens }) {
      return `<del>${this.parser.parseInline(tokens)}</del>`;
    }
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const cleanHref = cleanUrl(href);
      if (cleanHref === null) {
        return text;
      }
      href = cleanHref;
      let out = '<a href="' + href + '"';
      if (title) {
        out += ' title="' + escape2(title) + '"';
      }
      out += ">" + text + "</a>";
      return out;
    }
    image({ href, title, text, tokens }) {
      if (tokens) {
        text = this.parser.parseInline(tokens, this.parser.textRenderer);
      }
      const cleanHref = cleanUrl(href);
      if (cleanHref === null) {
        return escape2(text);
      }
      href = cleanHref;
      let out = `<img src="${href}" alt="${text}"`;
      if (title) {
        out += ` title="${escape2(title)}"`;
      }
      out += ">";
      return out;
    }
    text(token) {
      return "tokens" in token && token.tokens ? this.parser.parseInline(token.tokens) : "escaped" in token && token.escaped ? token.text : escape2(token.text);
    }
  };
  var _TextRenderer = class {
    // no need for block level renderers
    strong({ text }) {
      return text;
    }
    em({ text }) {
      return text;
    }
    codespan({ text }) {
      return text;
    }
    del({ text }) {
      return text;
    }
    html({ text }) {
      return text;
    }
    text({ text }) {
      return text;
    }
    link({ text }) {
      return "" + text;
    }
    image({ text }) {
      return "" + text;
    }
    br() {
      return "";
    }
  };
  var _Parser = class __Parser {
    options;
    renderer;
    textRenderer;
    constructor(options2) {
      this.options = options2 || _defaults;
      this.options.renderer = this.options.renderer || new _Renderer();
      this.renderer = this.options.renderer;
      this.renderer.options = this.options;
      this.renderer.parser = this;
      this.textRenderer = new _TextRenderer();
    }
    /**
     * Static Parse Method
     */
    static parse(tokens, options2) {
      const parser2 = new __Parser(options2);
      return parser2.parse(tokens);
    }
    /**
     * Static Parse Inline Method
     */
    static parseInline(tokens, options2) {
      const parser2 = new __Parser(options2);
      return parser2.parseInline(tokens);
    }
    /**
     * Parse Loop
     */
    parse(tokens, top = true) {
      let out = "";
      for (let i = 0; i < tokens.length; i++) {
        const anyToken = tokens[i];
        if (this.options.extensions?.renderers?.[anyToken.type]) {
          const genericToken = anyToken;
          const ret = this.options.extensions.renderers[genericToken.type].call({ parser: this }, genericToken);
          if (ret !== false || !["space", "hr", "heading", "code", "table", "blockquote", "list", "html", "paragraph", "text"].includes(genericToken.type)) {
            out += ret || "";
            continue;
          }
        }
        const token = anyToken;
        switch (token.type) {
          case "space": {
            out += this.renderer.space(token);
            continue;
          }
          case "hr": {
            out += this.renderer.hr(token);
            continue;
          }
          case "heading": {
            out += this.renderer.heading(token);
            continue;
          }
          case "code": {
            out += this.renderer.code(token);
            continue;
          }
          case "table": {
            out += this.renderer.table(token);
            continue;
          }
          case "blockquote": {
            out += this.renderer.blockquote(token);
            continue;
          }
          case "list": {
            out += this.renderer.list(token);
            continue;
          }
          case "html": {
            out += this.renderer.html(token);
            continue;
          }
          case "paragraph": {
            out += this.renderer.paragraph(token);
            continue;
          }
          case "text": {
            let textToken = token;
            let body = this.renderer.text(textToken);
            while (i + 1 < tokens.length && tokens[i + 1].type === "text") {
              textToken = tokens[++i];
              body += "\n" + this.renderer.text(textToken);
            }
            if (top) {
              out += this.renderer.paragraph({
                type: "paragraph",
                raw: body,
                text: body,
                tokens: [{ type: "text", raw: body, text: body, escaped: true }]
              });
            } else {
              out += body;
            }
            continue;
          }
          default: {
            const errMsg = 'Token with "' + token.type + '" type was not found.';
            if (this.options.silent) {
              console.error(errMsg);
              return "";
            } else {
              throw new Error(errMsg);
            }
          }
        }
      }
      return out;
    }
    /**
     * Parse Inline Tokens
     */
    parseInline(tokens, renderer = this.renderer) {
      let out = "";
      for (let i = 0; i < tokens.length; i++) {
        const anyToken = tokens[i];
        if (this.options.extensions?.renderers?.[anyToken.type]) {
          const ret = this.options.extensions.renderers[anyToken.type].call({ parser: this }, anyToken);
          if (ret !== false || !["escape", "html", "link", "image", "strong", "em", "codespan", "br", "del", "text"].includes(anyToken.type)) {
            out += ret || "";
            continue;
          }
        }
        const token = anyToken;
        switch (token.type) {
          case "escape": {
            out += renderer.text(token);
            break;
          }
          case "html": {
            out += renderer.html(token);
            break;
          }
          case "link": {
            out += renderer.link(token);
            break;
          }
          case "image": {
            out += renderer.image(token);
            break;
          }
          case "strong": {
            out += renderer.strong(token);
            break;
          }
          case "em": {
            out += renderer.em(token);
            break;
          }
          case "codespan": {
            out += renderer.codespan(token);
            break;
          }
          case "br": {
            out += renderer.br(token);
            break;
          }
          case "del": {
            out += renderer.del(token);
            break;
          }
          case "text": {
            out += renderer.text(token);
            break;
          }
          default: {
            const errMsg = 'Token with "' + token.type + '" type was not found.';
            if (this.options.silent) {
              console.error(errMsg);
              return "";
            } else {
              throw new Error(errMsg);
            }
          }
        }
      }
      return out;
    }
  };
  var _Hooks = class {
    options;
    block;
    constructor(options2) {
      this.options = options2 || _defaults;
    }
    static passThroughHooks = /* @__PURE__ */ new Set([
      "preprocess",
      "postprocess",
      "processAllTokens"
    ]);
    /**
     * Process markdown before marked
     */
    preprocess(markdown) {
      return markdown;
    }
    /**
     * Process HTML after marked is finished
     */
    postprocess(html2) {
      return html2;
    }
    /**
     * Process all tokens before walk tokens
     */
    processAllTokens(tokens) {
      return tokens;
    }
    /**
     * Provide function to tokenize markdown
     */
    provideLexer() {
      return this.block ? _Lexer.lex : _Lexer.lexInline;
    }
    /**
     * Provide function to parse tokens
     */
    provideParser() {
      return this.block ? _Parser.parse : _Parser.parseInline;
    }
  };
  var Marked = class {
    defaults = _getDefaults();
    options = this.setOptions;
    parse = this.parseMarkdown(true);
    parseInline = this.parseMarkdown(false);
    Parser = _Parser;
    Renderer = _Renderer;
    TextRenderer = _TextRenderer;
    Lexer = _Lexer;
    Tokenizer = _Tokenizer;
    Hooks = _Hooks;
    constructor(...args) {
      this.use(...args);
    }
    /**
     * Run callback for every token
     */
    walkTokens(tokens, callback) {
      let values = [];
      for (const token of tokens) {
        values = values.concat(callback.call(this, token));
        switch (token.type) {
          case "table": {
            const tableToken = token;
            for (const cell of tableToken.header) {
              values = values.concat(this.walkTokens(cell.tokens, callback));
            }
            for (const row of tableToken.rows) {
              for (const cell of row) {
                values = values.concat(this.walkTokens(cell.tokens, callback));
              }
            }
            break;
          }
          case "list": {
            const listToken = token;
            values = values.concat(this.walkTokens(listToken.items, callback));
            break;
          }
          default: {
            const genericToken = token;
            if (this.defaults.extensions?.childTokens?.[genericToken.type]) {
              this.defaults.extensions.childTokens[genericToken.type].forEach((childTokens) => {
                const tokens2 = genericToken[childTokens].flat(Infinity);
                values = values.concat(this.walkTokens(tokens2, callback));
              });
            } else if (genericToken.tokens) {
              values = values.concat(this.walkTokens(genericToken.tokens, callback));
            }
          }
        }
      }
      return values;
    }
    use(...args) {
      const extensions = this.defaults.extensions || { renderers: {}, childTokens: {} };
      args.forEach((pack) => {
        const opts = { ...pack };
        opts.async = this.defaults.async || opts.async || false;
        if (pack.extensions) {
          pack.extensions.forEach((ext2) => {
            if (!ext2.name) {
              throw new Error("extension name required");
            }
            if ("renderer" in ext2) {
              const prevRenderer = extensions.renderers[ext2.name];
              if (prevRenderer) {
                extensions.renderers[ext2.name] = function(...args2) {
                  let ret = ext2.renderer.apply(this, args2);
                  if (ret === false) {
                    ret = prevRenderer.apply(this, args2);
                  }
                  return ret;
                };
              } else {
                extensions.renderers[ext2.name] = ext2.renderer;
              }
            }
            if ("tokenizer" in ext2) {
              if (!ext2.level || ext2.level !== "block" && ext2.level !== "inline") {
                throw new Error("extension level must be 'block' or 'inline'");
              }
              const extLevel = extensions[ext2.level];
              if (extLevel) {
                extLevel.unshift(ext2.tokenizer);
              } else {
                extensions[ext2.level] = [ext2.tokenizer];
              }
              if (ext2.start) {
                if (ext2.level === "block") {
                  if (extensions.startBlock) {
                    extensions.startBlock.push(ext2.start);
                  } else {
                    extensions.startBlock = [ext2.start];
                  }
                } else if (ext2.level === "inline") {
                  if (extensions.startInline) {
                    extensions.startInline.push(ext2.start);
                  } else {
                    extensions.startInline = [ext2.start];
                  }
                }
              }
            }
            if ("childTokens" in ext2 && ext2.childTokens) {
              extensions.childTokens[ext2.name] = ext2.childTokens;
            }
          });
          opts.extensions = extensions;
        }
        if (pack.renderer) {
          const renderer = this.defaults.renderer || new _Renderer(this.defaults);
          for (const prop in pack.renderer) {
            if (!(prop in renderer)) {
              throw new Error(`renderer '${prop}' does not exist`);
            }
            if (["options", "parser"].includes(prop)) {
              continue;
            }
            const rendererProp = prop;
            const rendererFunc = pack.renderer[rendererProp];
            const prevRenderer = renderer[rendererProp];
            renderer[rendererProp] = (...args2) => {
              let ret = rendererFunc.apply(renderer, args2);
              if (ret === false) {
                ret = prevRenderer.apply(renderer, args2);
              }
              return ret || "";
            };
          }
          opts.renderer = renderer;
        }
        if (pack.tokenizer) {
          const tokenizer = this.defaults.tokenizer || new _Tokenizer(this.defaults);
          for (const prop in pack.tokenizer) {
            if (!(prop in tokenizer)) {
              throw new Error(`tokenizer '${prop}' does not exist`);
            }
            if (["options", "rules", "lexer"].includes(prop)) {
              continue;
            }
            const tokenizerProp = prop;
            const tokenizerFunc = pack.tokenizer[tokenizerProp];
            const prevTokenizer = tokenizer[tokenizerProp];
            tokenizer[tokenizerProp] = (...args2) => {
              let ret = tokenizerFunc.apply(tokenizer, args2);
              if (ret === false) {
                ret = prevTokenizer.apply(tokenizer, args2);
              }
              return ret;
            };
          }
          opts.tokenizer = tokenizer;
        }
        if (pack.hooks) {
          const hooks = this.defaults.hooks || new _Hooks();
          for (const prop in pack.hooks) {
            if (!(prop in hooks)) {
              throw new Error(`hook '${prop}' does not exist`);
            }
            if (["options", "block"].includes(prop)) {
              continue;
            }
            const hooksProp = prop;
            const hooksFunc = pack.hooks[hooksProp];
            const prevHook = hooks[hooksProp];
            if (_Hooks.passThroughHooks.has(prop)) {
              hooks[hooksProp] = (arg) => {
                if (this.defaults.async) {
                  return Promise.resolve(hooksFunc.call(hooks, arg)).then((ret2) => {
                    return prevHook.call(hooks, ret2);
                  });
                }
                const ret = hooksFunc.call(hooks, arg);
                return prevHook.call(hooks, ret);
              };
            } else {
              hooks[hooksProp] = (...args2) => {
                let ret = hooksFunc.apply(hooks, args2);
                if (ret === false) {
                  ret = prevHook.apply(hooks, args2);
                }
                return ret;
              };
            }
          }
          opts.hooks = hooks;
        }
        if (pack.walkTokens) {
          const walkTokens2 = this.defaults.walkTokens;
          const packWalktokens = pack.walkTokens;
          opts.walkTokens = function(token) {
            let values = [];
            values.push(packWalktokens.call(this, token));
            if (walkTokens2) {
              values = values.concat(walkTokens2.call(this, token));
            }
            return values;
          };
        }
        this.defaults = { ...this.defaults, ...opts };
      });
      return this;
    }
    setOptions(opt) {
      this.defaults = { ...this.defaults, ...opt };
      return this;
    }
    lexer(src, options2) {
      return _Lexer.lex(src, options2 ?? this.defaults);
    }
    parser(tokens, options2) {
      return _Parser.parse(tokens, options2 ?? this.defaults);
    }
    parseMarkdown(blockType) {
      const parse2 = (src, options2) => {
        const origOpt = { ...options2 };
        const opt = { ...this.defaults, ...origOpt };
        const throwError = this.onError(!!opt.silent, !!opt.async);
        if (this.defaults.async === true && origOpt.async === false) {
          return throwError(new Error("marked(): The async option was set to true by an extension. Remove async: false from the parse options object to return a Promise."));
        }
        if (typeof src === "undefined" || src === null) {
          return throwError(new Error("marked(): input parameter is undefined or null"));
        }
        if (typeof src !== "string") {
          return throwError(new Error("marked(): input parameter is of type " + Object.prototype.toString.call(src) + ", string expected"));
        }
        if (opt.hooks) {
          opt.hooks.options = opt;
          opt.hooks.block = blockType;
        }
        const lexer2 = opt.hooks ? opt.hooks.provideLexer() : blockType ? _Lexer.lex : _Lexer.lexInline;
        const parser2 = opt.hooks ? opt.hooks.provideParser() : blockType ? _Parser.parse : _Parser.parseInline;
        if (opt.async) {
          return Promise.resolve(opt.hooks ? opt.hooks.preprocess(src) : src).then((src2) => lexer2(src2, opt)).then((tokens) => opt.hooks ? opt.hooks.processAllTokens(tokens) : tokens).then((tokens) => opt.walkTokens ? Promise.all(this.walkTokens(tokens, opt.walkTokens)).then(() => tokens) : tokens).then((tokens) => parser2(tokens, opt)).then((html2) => opt.hooks ? opt.hooks.postprocess(html2) : html2).catch(throwError);
        }
        try {
          if (opt.hooks) {
            src = opt.hooks.preprocess(src);
          }
          let tokens = lexer2(src, opt);
          if (opt.hooks) {
            tokens = opt.hooks.processAllTokens(tokens);
          }
          if (opt.walkTokens) {
            this.walkTokens(tokens, opt.walkTokens);
          }
          let html2 = parser2(tokens, opt);
          if (opt.hooks) {
            html2 = opt.hooks.postprocess(html2);
          }
          return html2;
        } catch (e) {
          return throwError(e);
        }
      };
      return parse2;
    }
    onError(silent, async) {
      return (e) => {
        e.message += "\nPlease report this to https://github.com/markedjs/marked.";
        if (silent) {
          const msg = "<p>An error occurred:</p><pre>" + escape2(e.message + "", true) + "</pre>";
          if (async) {
            return Promise.resolve(msg);
          }
          return msg;
        }
        if (async) {
          return Promise.reject(e);
        }
        throw e;
      };
    }
  };
  var markedInstance = new Marked();
  function marked(src, opt) {
    return markedInstance.parse(src, opt);
  }
  marked.options = marked.setOptions = function(options2) {
    markedInstance.setOptions(options2);
    marked.defaults = markedInstance.defaults;
    changeDefaults(marked.defaults);
    return marked;
  };
  marked.getDefaults = _getDefaults;
  marked.defaults = _defaults;
  marked.use = function(...args) {
    markedInstance.use(...args);
    marked.defaults = markedInstance.defaults;
    changeDefaults(marked.defaults);
    return marked;
  };
  marked.walkTokens = function(tokens, callback) {
    return markedInstance.walkTokens(tokens, callback);
  };
  marked.parseInline = markedInstance.parseInline;
  marked.Parser = _Parser;
  marked.parser = _Parser.parse;
  marked.Renderer = _Renderer;
  marked.TextRenderer = _TextRenderer;
  marked.Lexer = _Lexer;
  marked.lexer = _Lexer.lex;
  marked.Tokenizer = _Tokenizer;
  marked.Hooks = _Hooks;
  marked.parse = marked;
  var options = marked.options;
  var setOptions = marked.setOptions;
  var use = marked.use;
  var walkTokens = marked.walkTokens;
  var parseInline = marked.parseInline;
  var parser = _Parser.parse;
  var lexer = _Lexer.lex;

  // src/core/markdown/import.ts
  function shouldIgnoreEntry(name) {
    const parts = name.split("/");
    if (parts.includes("__MACOSX")) return true;
    const base = parts[parts.length - 1] ?? "";
    return !base || base === ".DS_Store" || base.startsWith("._");
  }
  function inspectMarkdownFolderEntries(entries) {
    const list2 = [];
    const seenPaths = /* @__PURE__ */ new Set();
    for (const entry of entries) {
      const name = cleanEntryName(entry.name);
      if (!name || name.endsWith("/")) continue;
      if (shouldIgnoreEntry(name)) continue;
      const key = name.toLowerCase();
      if (seenPaths.has(key)) {
        throw new Error(`压缩包内存在路径冲突的重复文件：${name}`);
      }
      seenPaths.add(key);
      list2.push({ name, bytes: entry.bytes });
    }
    if (list2.length === 0) {
      throw new Error("这个文件夹或归档是空的");
    }
    const decoder = new TextDecoder("utf-8");
    const textOf = (entry) => decoder.decode(entry.bytes);
    const buildAssetMap = (prefix) => {
      const map = {};
      for (const e of list2) {
        if (e.name.startsWith(prefix)) {
          const rel = e.name.slice(prefix.length);
          if (rel && !rel.endsWith("/")) {
            setOwn(map, `assets/${rel}`, e.bytes);
          }
        }
      }
      return map;
    };
    const mdTitle = (name) => stripMdExt(baseName(name));
    const rootFiles = [];
    const topDirs = [];
    const topSeen = /* @__PURE__ */ new Set();
    for (const e of list2) {
      const parts = e.name.split("/");
      if (parts.length === 1) {
        rootFiles.push(e);
      } else {
        const top = parts[0];
        if (!topSeen.has(top)) {
          topSeen.add(top);
          topDirs.push(top);
        }
      }
    }
    const rootMd = rootFiles.filter((e) => isMarkdownName(e.name));
    const otherTopDirs = topDirs.filter((d) => d !== "assets");
    if (rootMd.length === 1 && otherTopDirs.length === 0) {
      const firstMd = rootMd[0];
      const title = mdTitle(firstMd.name);
      return {
        level: "axis",
        title,
        pages: [
          {
            title,
            axes: [
              {
                title,
                path: firstMd.name,
                text: textOf(firstMd),
                assets: buildAssetMap("assets/")
              }
            ]
          }
        ],
        warnings: []
      };
    }
    if (rootMd.length === 0 && topDirs.length === 1) {
      const folder = topDirs[0];
      const folderPrefix = `${folder}/`;
      const inside = [];
      const subDirs = [];
      const subSeen = /* @__PURE__ */ new Set();
      for (const e of list2) {
        if (!e.name.startsWith(folderPrefix)) continue;
        const rest = e.name.slice(folderPrefix.length);
        const parts = rest.split("/");
        inside.push({ rest, parts, entry: e });
        if (parts.length > 1) {
          const sub = parts[0];
          if (!subSeen.has(sub)) {
            subSeen.add(sub);
            subDirs.push(sub);
          }
        }
      }
      const directMd = inside.filter((x) => x.parts.length === 1 && isMarkdownName(x.rest));
      const directAssets = buildAssetMap(`${folder}/assets/`);
      const contentSubDirs = subDirs.filter((d) => d !== "assets");
      if (directMd.length > 0 && contentSubDirs.length === 0) {
        return {
          level: "page",
          title: folder,
          pages: [
            {
              title: folder,
              axes: directMd.map((x) => ({
                title: mdTitle(x.rest),
                path: `${folder}/${x.rest}`,
                text: textOf(x.entry),
                assets: directAssets
              }))
            }
          ],
          warnings: []
        };
      }
      if (directMd.length === 0 && subDirs.length > 0) {
        const pages = [];
        for (const pageFolder of subDirs) {
          const pagePrefix = `${folder}/${pageFolder}/`;
          const axes = [];
          const assets = buildAssetMap(`${pagePrefix}assets/`);
          for (const x of inside) {
            if (!x.rest.startsWith(`${pageFolder}/`)) continue;
            const rest2 = x.rest.slice(pageFolder.length + 1);
            if (!rest2.includes("/") && isMarkdownName(rest2)) {
              axes.push({
                title: mdTitle(rest2),
                path: `${pagePrefix}${rest2}`,
                text: textOf(x.entry),
                assets
              });
            }
          }
          if (axes.length > 0) {
            pages.push({ title: pageFolder, axes });
          }
        }
        if (pages.length > 0) {
          return { level: "project", title: folder, pages, warnings: [] };
        }
      }
    }
    throw new Error(
      "无法识别的 Markdown 目录结构：需要时间轴级（根目录一个 md，可带 assets/）、页面级（一个页面文件夹，里面是 md）或项目级（项目文件夹 / 页面文件夹 / md）"
    );
  }
  var inspectMarkdownZipEntries = inspectMarkdownFolderEntries;
  var ATX_HEADING_RE = /^( {0,3})(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
  function matchOpenFence(line) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (!m || !m[1]) return null;
    const seq = m[1];
    const char = seq.charAt(0) === "`" ? "`" : "~";
    if (char === "`" && line.slice(m[0].length).includes("`")) return null;
    return { char, length: seq.length };
  }
  function isClosingFence(line, fence) {
    const trimmed = line.replace(/^ {0,3}/, "");
    const re = fence.char === "`" ? /^(`{3,})[ \t]*$/ : /^(~{3,})[ \t]*$/;
    const m = re.exec(trimmed);
    return Boolean(m && m[1] && m[1].length >= fence.length);
  }
  function parseSectionLines(rawLines, opts) {
    let start = 0;
    while (start < rawLines.length && !(rawLines[start] ?? "").trim()) start++;
    let end = rawLines.length;
    while (end > start && !(rawLines[end - 1] ?? "").trim()) end--;
    let lines = rawLines.slice(start, end);
    let time = "";
    const firstLine = lines[0];
    if (firstLine !== void 0 && /^ {0,3}> ?时刻[：:]/.test(firstLine)) {
      time = firstLine.replace(/^ {0,3}> ?时刻[：:]\s?/, "").trim();
      lines = lines.slice(1);
      while (lines.length > 0 && !(lines[0] ?? "").trim()) lines.shift();
    }
    const bodyLines = [];
    const bodyTail = [];
    const pendingBlanks = [];
    const links = [];
    let media = [];
    let mode = "body";
    let fence = null;
    const rawMediaCandidates = /* @__PURE__ */ new Set();
    for (const line of lines) {
      if (fence) {
        if (mode === "body") {
          bodyLines.push(line);
        } else {
          if (pendingBlanks.length > 0) {
            bodyTail.push(...pendingBlanks);
            pendingBlanks.length = 0;
          }
          bodyTail.push(line);
        }
        if (isClosingFence(line, fence)) fence = null;
        continue;
      }
      const open = matchOpenFence(line);
      if (open && mode === "body") {
        fence = open;
        bodyLines.push(line);
        continue;
      }
      const trimmed = line.trim();
      const labelMatch = LINK_LABEL_RE.exec(line);
      if (labelMatch) {
        pendingBlanks.length = 0;
        mode = labelMatch[1] === "媒体" ? "media" : "links";
        continue;
      }
      if (mode === "media") {
        if (!trimmed) {
          if (bodyTail.length > 0) pendingBlanks.push(line);
          continue;
        }
        const parsedMedia = parseLinkLine(trimmed);
        if (parsedMedia) {
          pendingBlanks.length = 0;
          let kind;
          let caption;
          if (parsedMedia.image) {
            kind = "image";
            caption = unescapeLinkText(parsedMedia.label);
          } else {
            kind = mediaKindFromLabel(parsedMedia.label) || mediaKindFromName(parsedMedia.dest);
            const rawLabel = unescapeLinkText(parsedMedia.label);
            const mm = /^(视频|音频)[：:]?(.*)$/.exec(rawLabel);
            caption = mm ? mm[2] ?? "" : rawLabel;
          }
          media.push({
            kind,
            caption,
            dest: parsedMedia.dest,
            raw: trimmed,
            inSection: true
          });
        } else {
          if (pendingBlanks.length > 0) {
            bodyTail.push(...pendingBlanks);
            pendingBlanks.length = 0;
          }
          bodyTail.push(line);
        }
        continue;
      }
      if (mode === "links") {
        if (!trimmed) {
          if (bodyTail.length > 0) pendingBlanks.push(line);
          continue;
        }
        const bullet2 = /^[-*+]\s+(.*)$/.exec(trimmed);
        if (bullet2 && bullet2[1] !== void 0) {
          const parsedLink = parseLinkLine(bullet2[1]);
          if (parsedLink && !parsedLink.image) {
            pendingBlanks.length = 0;
            links.push({
              label: unescapeLinkText(parsedLink.label),
              dest: parsedLink.dest
            });
            continue;
          }
        }
        if (pendingBlanks.length > 0) {
          bodyTail.push(...pendingBlanks);
          pendingBlanks.length = 0;
        }
        bodyTail.push(line);
        continue;
      }
      if (opts.extractBodyMedia) {
        if (trimmed && (trimmed.startsWith("!") || trimmed.startsWith("["))) {
          rawMediaCandidates.add(trimmed);
        }
      }
      bodyLines.push(unescapePlainLine(line));
    }
    let body = trimBlankLines(bodyLines.join("\n"));
    const tail = trimBlankLines(bodyTail.join("\n"));
    if (tail) {
      body = body ? `${body}

${tail}` : tail;
    }
    if (opts.extractBodyMedia && body) {
      const bodyMedia = [];
      let offset = 0;
      let bodyFence = null;
      for (const bodyLine of body.split("\n")) {
        if (bodyFence) {
          if (isClosingFence(bodyLine, bodyFence)) bodyFence = null;
          offset += bodyLine.length + 1;
          continue;
        }
        const open = matchOpenFence(bodyLine);
        if (open) {
          bodyFence = open;
          offset += bodyLine.length + 1;
          continue;
        }
        const trimmedLine = bodyLine.trim();
        if (!trimmedLine || !rawMediaCandidates.has(trimmedLine)) {
          offset += bodyLine.length + 1;
          continue;
        }
        const lead = bodyLine.indexOf(trimmedLine);
        const ref = trimmedLine.startsWith("!") || trimmedLine.startsWith("[") ? parseLinkLine(trimmedLine) : null;
        if (ref && (ref.image || mediaKindFromLabel(ref.label) || isLocalMediaDest(ref.dest))) {
          let refKind;
          let refCaption;
          if (ref.image) {
            refKind = "image";
            refCaption = unescapeLinkText(ref.label);
          } else {
            const lab = unescapeLinkText(ref.label);
            refKind = mediaKindFromLabel(lab) || mediaKindFromName(ref.dest);
            const m2 = /^(视频|音频)[：:]?(.*)$/.exec(lab);
            refCaption = m2 ? m2[2] ?? "" : lab;
          }
          bodyMedia.push({
            kind: refKind,
            caption: refCaption,
            dest: ref.dest,
            raw: trimmedLine,
            inSection: false,
            start: offset + lead,
            end: offset + lead + trimmedLine.length
          });
        }
        offset += bodyLine.length + 1;
      }
      media = bodyMedia.concat(media);
    }
    return { time, body, links, media };
  }
  function parseMarkdown(text, options2) {
    const opts = options2 ?? {};
    const normalized = normalizeNewlines(text);
    const tokens = marked.lexer(normalized, { gfm: true, breaks: false });
    const roots = [];
    const stack = [];
    const preambleChunks = [];
    const warnings = [];
    let current2 = null;
    const pushNode = (node) => {
      while (stack.length > 0 && stack[stack.length - 1].depth >= node.depth) {
        stack.pop();
      }
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(node);
      else roots.push(node);
      stack.push(node);
      return node;
    };
    for (const token of tokens) {
      if (token.type === "heading") {
        const firstLine = token.raw.split("\n", 1)[0] ?? "";
        const headingMatch = ATX_HEADING_RE.exec(firstLine);
        if (headingMatch && headingMatch[2]) {
          let title = headingMatch[3] ?? "";
          title = title.replace(/[ \t]+#+[ \t]*$/, "");
          title = unescapeHeadingTitle(title).trim();
          const node = pushNode({
            title,
            depth: headingMatch[2].length,
            children: [],
            chunks: []
          });
          current2 = node;
          const afterHeading = token.raw.slice(firstLine.length);
          if (afterHeading) {
            node.chunks.push(afterHeading);
          }
          continue;
        }
      }
      if (current2) current2.chunks.push(token.raw);
      else preambleChunks.push(token.raw);
    }
    const finalize2 = (node) => {
      const rawLines = node.chunks.join("").split("\n");
      const section = parseSectionLines(rawLines, opts);
      return {
        title: node.title,
        depth: node.depth,
        time: section.time,
        body: section.body,
        links: section.links,
        media: section.media,
        children: node.children.map(finalize2)
      };
    };
    const outRoots = roots.map(finalize2);
    const preambleText = preambleChunks.join("");
    if (trimBlankLines(preambleText)) {
      const pre = parseSectionLines(preambleText.split("\n"), opts);
      outRoots.unshift({
        title: "前言",
        depth: 1,
        time: pre.time,
        body: pre.body,
        links: pre.links,
        media: pre.media,
        children: [],
        isPreamble: true
      });
      warnings.push("第一个标题之前的内容已保留为顶层节点「前言」");
    }
    return { nodes: outRoots, warnings };
  }
  function collectMediaRefs(text) {
    const parsed = parseMarkdown(text, { extractBodyMedia: true });
    const out = [];
    const stack = [];
    for (let i = parsed.nodes.length - 1; i >= 0; i--) {
      const n = parsed.nodes[i];
      if (n) stack.push(n);
    }
    while (stack.length > 0) {
      const node = stack.pop();
      for (const m of node.media) {
        out.push({
          nodeTitle: node.title || "未命名节点",
          kind: m.kind,
          caption: m.caption,
          dest: m.dest,
          raw: m.raw,
          inSection: m.inSection
        });
      }
      for (let c = node.children.length - 1; c >= 0; c--) {
        const child = node.children[c];
        if (child) stack.push(child);
      }
    }
    return out;
  }
  function normalizeAssetLookup(assets) {
    const map = /* @__PURE__ */ new Map();
    for (const key of Object.keys(assets)) {
      const val = assets[key];
      if (!val) continue;
      const norm = cleanEntryName(key);
      map.set(norm, val);
      map.set(baseName(norm).toLowerCase(), val);
    }
    return map;
  }
  function findInMediaFiles(mediaFiles, name) {
    if (!mediaFiles || !name) return null;
    const lower = name.toLowerCase();
    if (mediaFiles instanceof Map) {
      const direct = mediaFiles.get(lower) ?? mediaFiles.get(name);
      if (direct) return direct;
      for (const item of mediaFiles.values()) {
        if (item && item.name && item.name.toLowerCase() === lower) return item;
      }
      return null;
    }
    const record = mediaFiles;
    if (hasOwn(record, lower) && record[lower]) return record[lower];
    if (hasOwn(record, name) && record[name]) return record[name];
    for (const key of Object.keys(record)) {
      const item = record[key];
      if (item && item.name && item.name.toLowerCase() === lower) return item;
    }
    return null;
  }
  function lookupMedia(ref, axisAssets, mediaFiles) {
    const dest = String(ref.dest || "").trim();
    if (!dest || /^(https?:|data:|blob:)/i.test(dest)) return null;
    const clean = dest.split("#")[0]?.split("?")[0] ?? "";
    const decoded = decodeDestPath(clean);
    const keys = [];
    let name = "";
    if (/^file:/i.test(decoded)) {
      name = baseName(fromFileUrl(decoded));
      keys.push(name.toLowerCase());
    } else if (isAbsoluteLocalPath(decoded)) {
      name = baseName(decoded);
      keys.push(name.toLowerCase());
    } else {
      const rel = resolveRelativePath("", decoded.replace(/^\.\//, ""));
      keys.push(rel);
      keys.push(clean.replace(/^\.\//, ""));
      name = baseName(decoded);
      keys.push(name.toLowerCase());
    }
    for (const key of keys) {
      const hit = axisAssets.get(key);
      if (hit !== void 0) {
        const nm = name || baseName(key) || "media";
        return { name: nm, bytes: hit, mime: guessMime(nm) };
      }
    }
    const picked = findInMediaFiles(mediaFiles, name);
    if (picked) {
      const nm = picked.name || name || "media";
      return {
        name: nm,
        bytes: picked.bytes,
        mime: picked.mime || guessMime(nm)
      };
    }
    return null;
  }
  function resolveImportedLink(rawLink, record, selfId, axisByPath) {
    const dest = String(rawLink.dest || "").trim();
    const label = rawLink.label || "";
    if (!dest) {
      return { ok: false, reason: formatBrokenLinkReason({ kind: "empty-target" }) };
    }
    if (dest.startsWith("#")) {
      const slug = decodeDestPath(dest.slice(1));
      const targetId = record.anchors.get(slug);
      if (!targetId) {
        return { ok: false, reason: formatBrokenLinkReason({ kind: "missing-anchor", slug }) };
      }
      if (targetId === selfId) {
        return { ok: false, reason: formatBrokenLinkReason({ kind: "self-link" }) };
      }
      return { ok: true, link: { type: "node", target: targetId, label } };
    }
    if (/^file:/i.test(dest)) {
      return { ok: true, link: { type: "file", target: fromFileUrl(dest), label } };
    }
    if (isAbsoluteLocalPath(dest)) {
      return { ok: true, link: { type: "file", target: dest, label } };
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(dest)) {
      const restored = dest.replace(/%28/gi, "(").replace(/%29/gi, ")");
      const cleaned = sanitizeWebTarget(restored);
      if (!cleaned) {
        return { ok: false, reason: "不支持的链接协议（仅允许 http/https）" };
      }
      return { ok: true, link: { type: "web", target: cleaned, label } };
    }
    const hashAt = dest.indexOf("#");
    const pathPart = hashAt >= 0 ? dest.slice(0, hashAt) : dest;
    const anchorPart = hashAt >= 0 ? decodeDestPath(dest.slice(hashAt + 1)) : "";
    const decodedPath = decodeDestPath(pathPart);
    if (!isMarkdownName(decodedPath)) {
      return { ok: true, link: { type: "file", target: decodedPath, label } };
    }
    const resolvedPath = resolveRelativePath(record.path, decodedPath);
    const targetAxis = axisByPath.get(resolvedPath);
    if (!targetAxis) {
      return {
        ok: false,
        reason: formatBrokenLinkReason({ kind: "unimported-file", path: decodedPath })
      };
    }
    if (!anchorPart) {
      return { ok: true, link: { type: "axis", target: targetAxis.axisId, label } };
    }
    const tid = targetAxis.anchors.get(anchorPart);
    if (!tid) {
      return {
        ok: false,
        reason: formatBrokenLinkReason({ kind: "missing-file-anchor", slug: anchorPart })
      };
    }
    if (tid === selfId) {
      return { ok: false, reason: formatBrokenLinkReason({ kind: "self-link" }) };
    }
    return { ok: true, link: { type: "node", target: tid, label } };
  }
  function prepareMarkdownImport(source, opts) {
    const options2 = opts ?? {};
    const downgradeMedia = options2.downgradeMedia === true || options2.mediaStrategy === "downgrade";
    const warnings = [...source.warnings];
    const assetMap = {};
    const embeddedAssets = /* @__PURE__ */ new Map();
    const nodeMap = {};
    const outPages = [];
    const axisRecords = [];
    const axisByPath = /* @__PURE__ */ new Map();
    const stats = { pages: 0, axes: 0, nodes: 0, media: 0, links: 0 };
    for (const page of source.pages) {
      const pageId = uid("pg");
      const outPage = {
        id: pageId,
        title: page.title || "未命名页面",
        axes: [],
        unfiled: []
      };
      for (const axis of page.axes) {
        const axisId = uid("ax");
        const parsed = parseMarkdown(axis.text || "", {
          extractBodyMedia: Boolean(options2.bodyMedia)
        });
        for (const w of parsed.warnings) warnings.push(w);
        const record = {
          pageId,
          axisId,
          title: axis.title || "未命名时间轴",
          path: cleanEntryName(axis.path || `${axis.title || "未命名时间轴"}.md`),
          assets: normalizeAssetLookup(axis.assets || {}),
          anchors: /* @__PURE__ */ new Map(),
          preorder: [],
          rootIds: []
        };
        const slugger = createSlugger();
        const idByRaw = /* @__PURE__ */ new WeakMap();
        const stack = [];
        for (let i = parsed.nodes.length - 1; i >= 0; i--) {
          const rn = parsed.nodes[i];
          if (rn) stack.push(rn);
        }
        while (stack.length > 0) {
          const raw = stack.pop();
          const id = uid("nd");
          idByRaw.set(raw, id);
          const slug = slugger.next(raw.title || "");
          record.anchors.set(slug, id);
          record.preorder.push({ id, raw });
          for (let c = raw.children.length - 1; c >= 0; c--) {
            const child = raw.children[c];
            if (child) stack.push(child);
          }
        }
        for (const { id, raw } of record.preorder) {
          const childIds = [];
          for (const child of raw.children) {
            const cid = idByRaw.get(child);
            if (cid) childIds.push(cid);
          }
          setOwn(nodeMap, id, {
            id,
            title: raw.title,
            body: raw.body,
            time: raw.time,
            color: "",
            media: [],
            links: [],
            children: childIds
          });
        }
        for (const rootRaw of parsed.nodes) {
          const rid = idByRaw.get(rootRaw);
          if (rid) record.rootIds.push(rid);
        }
        axisRecords.push(record);
        axisByPath.set(record.path, record);
        outPage.axes.push({ id: axisId, title: record.title, nodes: record.rootIds });
        stats.axes++;
      }
      outPages.push(outPage);
      stats.pages++;
    }
    for (const record of axisRecords) {
      for (const { id, raw: parsedNode } of record.preorder) {
        const node = nodeMap[id];
        let body = parsedNode.body;
        const removeSpans = [];
        const extraLines = [];
        for (const ref of parsedNode.media) {
          const found = downgradeMedia ? null : lookupMedia(ref, record.assets, options2.mediaFiles);
          if (!found) {
            if (ref.inSection) extraLines.push(ref.raw);
            const desc = `「${ref.caption || ref.dest}」` + (ref.caption && ref.caption !== ref.dest ? `（${ref.dest}）` : "");
            if (downgradeMedia) {
              warnings.push(
                `节点「${parsedNode.title || "未命名节点"}」的媒体${desc}已按选择降级为普通正文`
              );
            } else {
              const why = /^(https?:|data:|blob:)/i.test(ref.dest) ? "远程媒体无法离线获取" : "目标文件未找到";
              warnings.push(
                `节点「${parsedNode.title || "未命名节点"}」的媒体${desc}${why}，已保留为正文`
              );
            }
            continue;
          }
          const aid = uid("as");
          const name = found.name || "media";
          const mime = found.mime || guessMime(name);
          const fileExt = ext(name) || "bin";
          setOwn(assetMap, aid, {
            name,
            mime,
            mode: "embed",
            path: "",
            file: `assets/${aid}.${fileExt}`
          });
          embeddedAssets.set(aid, { bytes: found.bytes, mime, name });
          node.media.push({ asset: aid, caption: ref.caption || "" });
          if (!ref.inSection && typeof ref.start === "number" && typeof ref.end === "number") {
            removeSpans.push([ref.start, ref.end]);
          }
          stats.media++;
        }
        if (removeSpans.length > 0) {
          removeSpans.sort((a, b) => b[0] - a[0]);
          for (const [spanStart, spanEnd] of removeSpans) {
            body = body.slice(0, spanStart) + body.slice(spanEnd);
          }
          body = body.replace(/\n{3,}/g, "\n\n").split("\n").map((l) => l.replace(/[ \t]+$/g, "")).join("\n");
          body = trimBlankLines(body);
        }
        if (extraLines.length > 0) {
          const joined = extraLines.join("\n");
          body = body ? `${body}

${joined}` : joined;
        }
        for (const rawLink of parsedNode.links) {
          const resolved = resolveImportedLink(rawLink, record, node.id, axisByPath);
          if (resolved.ok) {
            node.links.push(resolved.link);
            stats.links++;
          } else {
            const displayLabel = rawLink.label || rawLink.dest;
            warnings.push(
              `节点「${parsedNode.title || "未命名节点"}」的链接「${displayLabel}」${resolved.reason}，已降级为正文`
            );
            const annotation = formatBrokenLinkText(displayLabel, resolved.reason);
            body = body ? `${body}

${annotation}` : annotation;
          }
        }
        node.body = body;
      }
    }
    stats.nodes = Object.keys(nodeMap).length;
    return {
      level: source.level,
      title: source.title,
      pages: outPages,
      nodes: nodeMap,
      assets: assetMap,
      embeddedAssets,
      warnings,
      stats
    };
  }
  function toProjectFromMarkdownImport(imported, title) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const pages = structuredClone(imported.pages);
    return {
      format: FORMAT,
      version: VERSION,
      meta: {
        title: title || imported.title || "未命名项目",
        createdAt: now,
        updatedAt: now
      },
      viewState: {
        view: "vertical",
        activePage: pages[0]?.id ?? "",
        connector: DEFAULT_CONNECTOR,
        collapsed: {}
      },
      assets: structuredClone(imported.assets),
      pages,
      nodes: structuredClone(imported.nodes)
    };
  }
  function defaultUndoLabel(level) {
    if (level === "project") return "导入 Markdown 项目";
    if (level === "page") return "导入 Markdown 页面";
    return "导入 Markdown 时间轴";
  }
  function applyMarkdownImportToStore(store, imported, opts) {
    const mode = opts?.mode ?? "append";
    const clonedPages = structuredClone(imported.pages);
    const clonedAssets = structuredClone(imported.assets);
    const clonedNodes = structuredClone(imported.nodes);
    const addedPages = [];
    const addedAxes = [];
    const addedNodes = Object.keys(clonedNodes);
    for (const page of clonedPages) {
      for (const axis of page.axes) {
        addedAxes.push(axis.id);
      }
    }
    if (mode === "replace") {
      const project = toProjectFromMarkdownImport(imported, opts?.projectTitle);
      const loadWarnings = store.load(project, { unsaved: true });
      for (const p of project.pages) addedPages.push(p.id);
      return {
        addedPages,
        addedAxes,
        addedNodes,
        embeddedAssets: new Map(imported.embeddedAssets),
        warnings: [...imported.warnings, ...loadWarnings]
      };
    }
    const label = opts?.undoLabel || defaultUndoLabel(imported.level);
    const wasInitialBlank = store.isInitialBlank();
    const createNewPage = opts?.createNewPage === true || opts?.createNewPage === void 0 && imported.level !== "axis";
    let focusPageId = null;
    store.batch(label, () => {
      store.commit(label, (draft) => {
        for (const aid of Object.keys(clonedAssets)) {
          setOwn(draft.assets, aid, clonedAssets[aid]);
        }
        for (const nid of Object.keys(clonedNodes)) {
          setOwn(draft.nodes, nid, clonedNodes[nid]);
        }
        if (wasInitialBlank) {
          if (imported.level === "axis" && clonedPages.length === 1) {
            const blankPage = draft.pages[0];
            const impPage = clonedPages[0];
            if (createNewPage || opts?.newPageTitle) {
              blankPage.title = opts?.newPageTitle || impPage.title || blankPage.title;
            }
            blankPage.axes = impPage.axes;
            blankPage.unfiled = [];
            addedPages.push(blankPage.id);
            focusPageId = blankPage.id;
          } else {
            if (clonedPages.length === 1 && opts?.newPageTitle) {
              clonedPages[0].title = opts.newPageTitle;
            }
            draft.pages = clonedPages;
            for (const p of clonedPages) addedPages.push(p.id);
            focusPageId = clonedPages[0]?.id ?? null;
          }
          return;
        }
        if (!createNewPage && clonedPages.length === 1) {
          const targetId = opts?.targetPageId || store.activePage().id;
          const targetPage = draft.pages.find((p) => p.id === targetId) ?? draft.pages.find((p) => p.id === store.activePage().id) ?? draft.pages[0];
          if (targetPage) {
            const importedAxes = clonedPages[0].axes;
            targetPage.axes.push(...importedAxes);
            focusPageId = targetPage.id;
            return;
          }
        }
        if (clonedPages.length === 1 && opts?.newPageTitle) {
          clonedPages[0].title = opts.newPageTitle;
        }
        draft.pages.push(...clonedPages);
        for (const p of clonedPages) addedPages.push(p.id);
        focusPageId = clonedPages[0]?.id ?? null;
      });
    });
    if (focusPageId) {
      store.setActivePage(focusPageId);
    }
    return {
      addedPages,
      addedAxes,
      addedNodes,
      embeddedAssets: new Map(imported.embeddedAssets),
      warnings: [...imported.warnings]
    };
  }

  // src/core/settings/shortcuts.ts
  var SHORTCUT_ACTIONS = [
    /* ---------------- 全局命令：带 Ctrl / Alt，输入框里也生效 ---------------- */
    { id: "project.new", group: "global", label: "新建项目", desc: "新建一个空白项目", defaultKey: "Ctrl+Shift+P" },
    { id: "project.open", group: "global", label: "打开项目", desc: "选择本地 zip 项目打开", defaultKey: "Ctrl+O" },
    { id: "project.save", group: "global", label: "保存", desc: "写回当前本地项目文件；没有句柄时另存为", defaultKey: "Ctrl+S" },
    { id: "project.saveAs", group: "global", label: "另存为", desc: "选择新位置保存 zip 项目包", defaultKey: "Ctrl+Shift+S" },
    { id: "drafts.open", group: "global", label: "草稿列表", desc: "保存当前为草稿、恢复或删除草稿", defaultKey: "Ctrl+Shift+D" },
    { id: "search.open", group: "global", label: "搜索节点", desc: "按标题、正文、时刻、链接文字搜索", defaultKey: "Ctrl+K" },
    { id: "canvas.focus", group: "global", label: "聚焦选中项", desc: "将选中的节点或时间轴居中聚焦到画布中心", defaultKey: "Ctrl+F" },
    { id: "print.open", group: "global", label: "打印视图", desc: "生成打印 / PDF / PNG 的排版预览", defaultKey: "Ctrl+P" },
    { id: "zoom.in", group: "global", label: "放大画布", desc: "画布放大一档", defaultKey: "Ctrl+=" },
    { id: "zoom.out", group: "global", label: "缩小画布", desc: "画布缩小一档", defaultKey: "Ctrl+-" },
    { id: "zoom.reset", group: "global", label: "恢复 100%", desc: "画布缩放回到 100%", defaultKey: "Ctrl+0" },
    { id: "edit.undo", group: "global", label: "撤销", desc: "撤销上一步编辑", defaultKey: "Ctrl+Z" },
    { id: "edit.redo", group: "global", label: "重做", desc: "重做被撤销的编辑", defaultKey: "Ctrl+Y", aliases: ["Ctrl+Shift+Z"] },
    { id: "edit.selectAll", group: "global", label: "全选节点", desc: "选中当前页面的全部节点", defaultKey: "Ctrl+A" },
    { id: "edit.copy", group: "global", label: "复制节点", desc: "复制选中的节点", defaultKey: "Ctrl+C" },
    { id: "edit.cut", group: "global", label: "剪切节点", desc: "剪切选中的节点", defaultKey: "Ctrl+X" },
    { id: "edit.duplicate", group: "global", label: "原地复制节点", desc: "原地复制一份选中的节点", defaultKey: "Ctrl+D" },
    { id: "help.open", group: "global", label: "打开帮助", desc: "查看界面布局与功能介绍", defaultKey: "Ctrl+H" },
    /* ---------------- 画布编辑命令：允许单键，只在画布 / 选中节点时生效 ---------------- */
    { id: "node.addAfter", group: "canvas", label: "新增同级节点", desc: "在选中节点后面新增同级节点", defaultKey: "Enter" },
    { id: "node.addChild", group: "canvas", label: "新增子节点", desc: "给选中节点新增一个子节点", defaultKey: "Tab" },
    { id: "node.delete", group: "canvas", label: "删除节点", desc: "删除选中的节点", defaultKey: "Delete" },
    { id: "node.moveUp", group: "canvas", label: "上移节点", desc: "在同级里往前挪一位", defaultKey: "Alt+ArrowUp" },
    { id: "node.moveDown", group: "canvas", label: "下移节点", desc: "在同级里往后挪一位", defaultKey: "Alt+ArrowDown" },
    { id: "canvas.prev", group: "canvas", label: "选择上一个节点", desc: "按显示顺序移到上一个节点", defaultKey: "ArrowUp" },
    { id: "canvas.next", group: "canvas", label: "选择下一个节点", desc: "按显示顺序移到下一个节点", defaultKey: "ArrowDown" },
    { id: "canvas.first", group: "canvas", label: "选择首个节点", desc: "跳到当前页第一个节点", defaultKey: "Home" },
    { id: "canvas.last", group: "canvas", label: "选择末尾节点", desc: "跳到当前页最后一个节点", defaultKey: "End" },
    { id: "selection.clear", group: "canvas", label: "取消选中", desc: "取消当前节点 / 时间轴选择", defaultKey: "Escape" }
  ];
  var SHORTCUT_BY_ID = (() => {
    const map = {};
    for (const action of SHORTCUT_ACTIONS) {
      setOwn(map, action.id, action);
    }
    return map;
  })();
  var RESERVED_SHORTCUTS = [
    "Ctrl+T",
    "Ctrl+W",
    "Ctrl+Shift+T",
    "Ctrl+Shift+W",
    "Ctrl+Shift+N",
    "Ctrl+Tab",
    "Ctrl+Shift+Tab",
    "Ctrl+F5",
    "Alt+F4",
    "F5",
    "F11",
    "F12"
  ];
  var RISKY_SHORTCUTS = [
    "Ctrl+N",
    "Ctrl+R",
    "Ctrl+Shift+R"
  ];
  var DISPLAY_KEY_MAP = {
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Escape: "Esc",
    Space: "Space"
  };
  var MODIFIER_KEYS = /* @__PURE__ */ new Set([
    "Control",
    "Shift",
    "Alt",
    "Meta",
    "OS",
    "AltGraph",
    "CapsLock"
  ]);
  function defaultShortcutBindings() {
    const out = {};
    for (const action of SHORTCUT_ACTIONS) {
      setOwn(out, action.id, action.defaultKey);
    }
    return out;
  }
  function isModifierKey(key) {
    return MODIFIER_KEYS.has(key);
  }
  function normalizeKeyName(key) {
    if (key === void 0 || key === null) return "";
    const k = String(key);
    if (!k) return "";
    if (k === " " || k === "Spacebar") return "Space";
    if (k === "Esc") return "Escape";
    if (k.length === 1) {
      return /[a-z]/i.test(k) ? k.toUpperCase() : k;
    }
    const lower = k.toLowerCase();
    if (lower === "space") return "Space";
    if (lower === "escape") return "Escape";
    if (lower === "delete" || lower === "del") return "Delete";
    if (lower === "enter" || lower === "return") return "Enter";
    if (lower === "tab") return "Tab";
    if (lower === "backspace") return "Backspace";
    if (lower === "arrowup" || lower === "up") return "ArrowUp";
    if (lower === "arrowdown" || lower === "down") return "ArrowDown";
    if (lower === "arrowleft" || lower === "left") return "ArrowLeft";
    if (lower === "arrowright" || lower === "right") return "ArrowRight";
    if (lower === "home") return "Home";
    if (lower === "end") return "End";
    if (lower === "pageup") return "PageUp";
    if (lower === "pagedown") return "PageDown";
    return k;
  }
  function normalizeCombo(combo) {
    if (typeof combo !== "string") return "";
    const s = combo.trim();
    if (!s) return "";
    let raw = "";
    let keyPart = "";
    if (s.length >= 2 && s.endsWith("++")) {
      raw = s.slice(0, -2);
      keyPart = "+";
    } else {
      const idx = s.lastIndexOf("+");
      if (idx < 0) {
        raw = "";
        keyPart = s;
      } else {
        raw = s.slice(0, idx);
        keyPart = s.slice(idx + 1);
      }
    }
    let ctrl = false;
    let alt = false;
    let shift = false;
    if (raw) {
      for (const part of raw.split("+")) {
        const p = part.trim().toLowerCase();
        if (!p) continue;
        if (p === "ctrl" || p === "control" || p === "meta" || p === "cmd" || p === "command") {
          ctrl = true;
        } else if (p === "alt" || p === "option") {
          alt = true;
        } else if (p === "shift") {
          shift = true;
        } else {
          return "";
        }
      }
    }
    let key = normalizeKeyName(keyPart.trim());
    if (!key || isModifierKey(key)) return "";
    if (key === "+" && ctrl) {
      key = "=";
      shift = false;
    }
    const out = [];
    if (ctrl) out.push("Ctrl");
    if (alt) out.push("Alt");
    if (shift) out.push("Shift");
    out.push(key);
    return out.join("+");
  }
  function comboFromEvent(ev) {
    if (!ev || isModifierKey(ev.key)) return "";
    let key = normalizeKeyName(ev.key);
    if (!key) return "";
    const ctrl = Boolean(ev.ctrlKey || ev.metaKey);
    const alt = Boolean(ev.altKey);
    let shift = Boolean(ev.shiftKey);
    if (key === "+" && ctrl) {
      key = "=";
      shift = false;
    }
    const parts = [];
    if (ctrl) parts.push("Ctrl");
    if (alt) parts.push("Alt");
    if (shift) parts.push("Shift");
    parts.push(key);
    return parts.join("+");
  }
  function formatCombo(combo) {
    const c = normalizeCombo(combo);
    if (!c) return "";
    return c.split("+").map((part) => hasOwn(DISPLAY_KEY_MAP, part) ? DISPLAY_KEY_MAP[part] ?? part : part).join("+");
  }
  function isReservedShortcut(combo) {
    const c = normalizeCombo(combo);
    return Boolean(c && RESERVED_SHORTCUTS.includes(c));
  }
  function isRiskyShortcut(combo) {
    const c = normalizeCombo(combo);
    return Boolean(c && RISKY_SHORTCUTS.includes(c));
  }
  function findShortcutConflict(actionId, combo, bindings) {
    const c = normalizeCombo(combo);
    if (!c) return null;
    const map = bindings ?? defaultShortcutBindings();
    for (const action of SHORTCUT_ACTIONS) {
      if (action.id === actionId) continue;
      const bound = hasOwn(map, action.id) ? map[action.id] : void 0;
      if (bound && normalizeCombo(bound) === c) {
        return action.id;
      }
      if (action.aliases) {
        for (const alias of action.aliases) {
          if (normalizeCombo(alias) === c) {
            return action.id;
          }
        }
      }
    }
    return null;
  }
  function validateShortcutBinding(actionId, combo, bindings) {
    if (!hasOwn(SHORTCUT_BY_ID, actionId)) {
      return { ok: false, code: "unknown", message: "未知命令" };
    }
    const def2 = SHORTCUT_BY_ID[actionId];
    if (combo === null || combo === "" || combo === void 0) {
      return { ok: true, combo: null };
    }
    const c = normalizeCombo(combo);
    if (!c) {
      return { ok: false, code: "invalid", message: "这个按键不能用作快捷键" };
    }
    if (isReservedShortcut(c)) {
      return {
        ok: false,
        code: "reserved",
        message: `${formatCombo(c)} 是浏览器保留的快捷键，无法绑定`
      };
    }
    if (/^Alt\+[1-9]$/.test(c)) {
      return {
        ok: false,
        code: "reserved",
        message: `${formatCombo(c)} 已用于快速跳转收藏的时间轴`
      };
    }
    if (def2.group === "global") {
      const hasGlobalMod = /(^|\+)(Ctrl|Alt)\+/.test(c);
      if (!hasGlobalMod) {
        return {
          ok: false,
          code: "modifier",
          message: "全局命令必须包含 Ctrl 或 Alt，避免和普通打字、单键操作冲突"
        };
      }
    }
    const conflict = findShortcutConflict(def2.id, c, bindings);
    if (conflict) {
      return {
        ok: false,
        code: "conflict",
        conflictAction: conflict,
        combo: c,
        message: `${formatCombo(c)} 已被「${SHORTCUT_BY_ID[conflict].label}」使用`
      };
    }
    return { ok: true, combo: c, risky: isRiskyShortcut(c) };
  }
  function buildShortcutHitMap(bindings) {
    const effective = normalizeBindings(bindings);
    const map = {};
    for (const action of SHORTCUT_ACTIONS) {
      const bound = effective[action.id];
      if (bound) {
        const normalized = normalizeCombo(bound);
        if (normalized) {
          setOwn(map, normalized, action.id);
        }
      }
    }
    for (const action of SHORTCUT_ACTIONS) {
      if (effective[action.id] !== action.defaultKey || !action.aliases) continue;
      for (const alias of action.aliases) {
        const normalized = normalizeCombo(alias);
        if (normalized && !hasOwn(map, normalized)) {
          setOwn(map, normalized, action.id);
        }
      }
    }
    return map;
  }
  function normalizeBindings(raw) {
    const next = defaultShortcutBindings();
    if (!raw || typeof raw !== "object") return next;
    for (const action of SHORTCUT_ACTIONS) {
      if (!hasOwn(raw, action.id)) continue;
      const val = raw[action.id];
      if (val === null || val === "") {
        setOwn(next, action.id, null);
      } else {
        const c = normalizeCombo(val);
        setOwn(next, action.id, c || action.defaultKey);
      }
    }
    return next;
  }
  function matchShortcutAction(ev, bindings) {
    const combo = comboFromEvent(ev);
    if (!combo) return null;
    const hitMap = buildShortcutHitMap(bindings);
    return hasOwn(hitMap, combo) ? hitMap[combo] ?? null : null;
  }

  // src/core/settings/settings.ts
  var SETTINGS_SCHEMA_VERSION = 1;
  var TYPOGRAPHY_ROLES = ["ui", "title", "body", "time"];
  var TYPOGRAPHY_ROLE_LABELS = {
    ui: "界面",
    title: "标题",
    body: "正文",
    time: "时刻"
  };
  var DEFAULT_TYPOGRAPHY = {
    ui: { fontId: "", size: 14, weight: 400, lineHeight: 1.6 },
    title: { fontId: "", size: 14, weight: 600, lineHeight: 1.45 },
    body: { fontId: "", size: 12.5, weight: 400, lineHeight: 1.55 },
    time: { fontId: "", size: 12, weight: 400, lineHeight: 1.4 }
  };
  var FONT_EXTENSIONS = ["woff2", "woff", "ttf", "otf"];
  var FONT_MIME_MAP = {
    woff2: "font/woff2",
    woff: "font/woff",
    ttf: "font/ttf",
    otf: "font/otf"
  };
  var FONT_CSS_FORMAT_MAP = {
    woff2: "woff2",
    woff: "woff",
    ttf: "truetype",
    otf: "opentype"
  };
  var MAX_FONT_BYTES = 30 * 1024 * 1024;
  var MAX_FONTS = 60;
  var DEFAULT_FONT_STACK = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", system-ui, sans-serif';
  var DEFAULT_PREFERENCES = {
    autoSave: true,
    defaultView: DEFAULT_VIEW_ORIENTATION,
    defaultConnector: DEFAULT_CONNECTOR,
    defaultTheme: DEFAULT_NODE_THEME,
    assetStoragePolicy: DEFAULT_ASSET_STORAGE_POLICY,
    assetThresholdMb: DEFAULT_ASSET_THRESHOLD_MB
  };
  var InvalidSettingsError = class extends Error {
    code = "INVALID_SETTINGS";
    constructor(message) {
      super(message);
      this.name = "InvalidSettingsError";
    }
  };
  var PlainObjectSchema2 = custom(
    (input) => typeof input === "object" && input !== null && !Array.isArray(input),
    "settings.json 顶层必须是 JSON 对象"
  );
  function isPlainObject4(val) {
    return safeParse(PlainObjectSchema2, val).success;
  }
  function clampNumber(value, min, max, fallback) {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }
  function normalizeRole(raw, fallback) {
    const obj = isPlainObject4(raw) ? raw : {};
    return {
      fontId: typeof obj.fontId === "string" ? obj.fontId : "",
      size: clampNumber(obj.size, 8, 72, fallback.size),
      weight: Math.round(clampNumber(obj.weight, 100, 900, fallback.weight)),
      lineHeight: clampNumber(obj.lineHeight, 1, 3, fallback.lineHeight)
    };
  }
  function isAllowedFontFormat(value) {
    return FONT_EXTENSIONS.includes(value);
  }
  function normalizeFonts(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const item of raw) {
      if (out.length >= MAX_FONTS) break;
      if (!isPlainObject4(item)) continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const file = typeof item.file === "string" ? item.file.trim() : "";
      if (!id || !file || seen.has(id)) continue;
      if (/[\\/:]|\.\./.test(file)) continue;
      const format = typeof item.format === "string" ? item.format.toLowerCase() : "";
      if (!isAllowedFontFormat(format)) continue;
      const size = Math.max(0, Math.round(Number(item.size) || 0));
      if (size > MAX_FONT_BYTES) continue;
      seen.add(id);
      out.push({
        id,
        file,
        name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : file,
        format,
        size,
        hash: typeof item.hash === "string" ? item.hash : "",
        createdAt: typeof item.createdAt === "string" ? item.createdAt : ""
      });
    }
    return out;
  }
  function defaultTypography() {
    return {
      ui: { ...DEFAULT_TYPOGRAPHY.ui },
      title: { ...DEFAULT_TYPOGRAPHY.title },
      body: { ...DEFAULT_TYPOGRAPHY.body },
      time: { ...DEFAULT_TYPOGRAPHY.time }
    };
  }
  function defaultAppSettings() {
    return {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      shortcuts: defaultShortcutBindings(),
      typography: { roles: defaultTypography() },
      fonts: [],
      onboarding: { helpSeen: false },
      preferences: { ...DEFAULT_PREFERENCES }
    };
  }
  function computePrintTypographyPt(roles) {
    const title = normalizeRole(roles?.title, DEFAULT_TYPOGRAPHY.title);
    const body = normalizeRole(roles?.body, DEFAULT_TYPOGRAPHY.body);
    const time = normalizeRole(roles?.time, DEFAULT_TYPOGRAPHY.time);
    return {
      title: `${(11.5 * title.size / DEFAULT_TYPOGRAPHY.title.size).toFixed(2)}pt`,
      body: `${(11 * body.size / DEFAULT_TYPOGRAPHY.body.size).toFixed(2)}pt`,
      time: `${(9.5 * time.size / DEFAULT_TYPOGRAPHY.time.size).toFixed(2)}pt`,
      titleWeight: title.weight,
      bodyWeight: body.weight,
      timeWeight: time.weight,
      titleLineHeight: title.lineHeight,
      bodyLineHeight: body.lineHeight,
      timeLineHeight: time.lineHeight
    };
  }
  function normalizeAppSettings(raw) {
    const base = defaultAppSettings();
    const obj = isPlainObject4(raw) ? raw : {};
    const shortcuts = base.shortcuts;
    if (isPlainObject4(obj.shortcuts)) {
      const rawShortcuts = obj.shortcuts;
      const accepted = {};
      for (const action of SHORTCUT_ACTIONS) {
        if (!hasOwn(rawShortcuts, action.id)) {
          setOwn(accepted, action.id, action.defaultKey);
          continue;
        }
        const value = rawShortcuts[action.id];
        if (value === null || value === "") {
          setOwn(accepted, action.id, null);
        }
      }
      for (const action of SHORTCUT_ACTIONS) {
        if (!hasOwn(rawShortcuts, action.id)) continue;
        const value = rawShortcuts[action.id];
        if (value === null || value === "") continue;
        const check = typeof value === "string" ? validateShortcutBinding(action.id, value, accepted) : { ok: false };
        if (check.ok && check.combo !== null) {
          setOwn(accepted, action.id, check.combo);
        } else {
          const fallbackCheck = validateShortcutBinding(action.id, action.defaultKey, accepted);
          setOwn(
            accepted,
            action.id,
            fallbackCheck.ok ? action.defaultKey : null
          );
        }
      }
      for (const action of SHORTCUT_ACTIONS) {
        const resolved = hasOwn(accepted, action.id) ? accepted[action.id] ?? null : null;
        setOwn(shortcuts, action.id, resolved);
      }
    }
    const rawTypo = isPlainObject4(obj.typography) ? obj.typography : {};
    const rawRoles = isPlainObject4(rawTypo.roles) ? rawTypo.roles : rawTypo;
    const roles = {};
    for (const role of TYPOGRAPHY_ROLES) {
      setOwn(
        roles,
        role,
        normalizeRole(hasOwn(rawRoles, role) ? rawRoles[role] : void 0, DEFAULT_TYPOGRAPHY[role])
      );
    }
    const rawOnboarding = isPlainObject4(obj.onboarding) ? obj.onboarding : {};
    const rawPref = isPlainObject4(obj.preferences) ? obj.preferences : {};
    return {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      shortcuts,
      typography: { roles },
      fonts: normalizeFonts(obj.fonts),
      onboarding: {
        helpSeen: rawOnboarding.helpSeen === true
      },
      preferences: {
        autoSave: typeof rawPref.autoSave === "boolean" ? rawPref.autoSave : DEFAULT_PREFERENCES.autoSave,
        defaultView: viewOrientation(rawPref.defaultView),
        defaultConnector: connectorStyle(rawPref.defaultConnector),
        defaultTheme: nodeThemeId(rawPref.defaultTheme),
        assetStoragePolicy: rawPref.assetStoragePolicy === "threshold" || rawPref.assetStoragePolicy === "ask" || rawPref.assetStoragePolicy === "copy" || rawPref.assetStoragePolicy === "link" ? rawPref.assetStoragePolicy : DEFAULT_PREFERENCES.assetStoragePolicy,
        assetThresholdMb: Math.round(clampNumber(rawPref.assetThresholdMb, 1, 2048, DEFAULT_PREFERENCES.assetThresholdMb))
      }
    };
  }
  function parseAppSettingsJson(jsonText) {
    if (typeof jsonText !== "string" || !jsonText.trim()) {
      throw new InvalidSettingsError("应用设置文件（settings.json）为空或内容无效");
    }
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new InvalidSettingsError("应用设置文件（settings.json）不是有效的 JSON，已保留原文件未覆盖");
    }
    if (!isPlainObject4(parsed)) {
      throw new InvalidSettingsError("应用设置文件（settings.json）顶层结构必须是对象，已保留原文件未覆盖");
    }
    return normalizeAppSettings(parsed);
  }
  function serializeAppSettings(settings) {
    return JSON.stringify(normalizeAppSettings(settings), null, 2);
  }

  // src/ui/controller/asset-runtime.ts
  function toBlobPart(bytes) {
    if (bytes.buffer instanceof ArrayBuffer) {
      return bytes;
    }
    return bytes.slice();
  }
  function createAssetRuntime() {
    const entries = /* @__PURE__ */ new Map();
    function revokeEntryUrl(entry) {
      if (entry && entry.url) {
        URL.revokeObjectURL(entry.url);
        entry.url = null;
      }
    }
    function adopt(assetId, bytes, mime) {
      const existing = entries.get(assetId);
      revokeEntryUrl(existing);
      const normalizedMime = mime || "application/octet-stream";
      const url = URL.createObjectURL(new Blob([toBlobPart(bytes)], { type: normalizedMime }));
      entries.set(assetId, {
        bytes,
        mime: normalizedMime,
        size: bytes.byteLength,
        url
      });
      return url;
    }
    function has2(assetId) {
      return entries.has(assetId);
    }
    function bytesOf(assetId) {
      return entries.get(assetId)?.bytes ?? null;
    }
    function urlOf(assetId) {
      const entry = entries.get(assetId);
      if (!entry) return null;
      if (!entry.url) {
        entry.url = URL.createObjectURL(new Blob([toBlobPart(entry.bytes)], { type: entry.mime }));
      }
      return entry.url;
    }
    function drop(assetId) {
      const entry = entries.get(assetId);
      if (!entry) return;
      revokeEntryUrl(entry);
      entries.delete(assetId);
    }
    function clear2() {
      for (const entry of entries.values()) {
        revokeEntryUrl(entry);
      }
      entries.clear();
    }
    function missingIds(project) {
      return Object.keys(project.assets).filter((id) => !entries.has(id));
    }
    function embeddedSize(project) {
      let total = 0;
      for (const id of Object.keys(project.assets)) {
        if (!hasOwn(project.assets, id)) continue;
        const asset = project.assets[id];
        if (asset && asset.mode === "embed") {
          total += entries.get(id)?.size ?? 0;
        }
      }
      return total;
    }
    return {
      urlOf,
      has: has2,
      bytesOf,
      missingIds,
      embeddedSize,
      adopt,
      drop,
      clear: clear2
    };
  }

  // src/ui/dom.ts
  var SVG_NS = "http://www.w3.org/2000/svg";
  function applyDataset(el, dataset) {
    for (const [k, v] of Object.entries(dataset)) {
      if (v === void 0) {
        delete el.dataset[k];
      } else {
        el.dataset[k] = v;
      }
    }
  }
  function applyStyle(el, style) {
    for (const [k, v] of Object.entries(style)) {
      if (v === void 0) {
        if (k.startsWith("--") || k.includes("-")) {
          el.style.removeProperty(k);
        } else {
          el.style[k] = "";
        }
        continue;
      }
      if (k.startsWith("--") || k.includes("-")) {
        el.style.setProperty(k, v);
      } else {
        el.style[k] = v;
      }
    }
  }
  function applyAttrs(el, attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (key === "class" || key === "className") {
        if (val != null) el.className = String(val);
        continue;
      }
      if (key === "dataset") {
        if (val && typeof val === "object") {
          applyDataset(el, val);
        }
        continue;
      }
      if (key === "style") {
        if (val && typeof val === "object") {
          applyStyle(el, val);
        }
        continue;
      }
      if (key.startsWith("on") && typeof val === "function") {
        el.addEventListener(key.slice(2).toLowerCase(), val);
        continue;
      }
      if (key === "draggable") {
        if (val === true || val === "true") {
          el.setAttribute("draggable", "true");
        } else if (val === false || val === "false") {
          el.setAttribute("draggable", "false");
        } else if (val == null) {
          el.removeAttribute("draggable");
        }
        continue;
      }
      if (key === "value") {
        if (val != null) {
          el.value = String(val);
        }
        continue;
      }
      if (key === "tabIndex" || key === "tabindex") {
        if (val != null) {
          el.tabIndex = Number(val);
        } else {
          el.removeAttribute("tabindex");
        }
        continue;
      }
      if (key === "htmlFor" || key === "for") {
        if (val != null) el.setAttribute("for", String(val));
        else el.removeAttribute("for");
        continue;
      }
      if (key === "disabled") {
        if ("disabled" in el) {
          el.disabled = Boolean(val);
        } else if (val) {
          el.setAttribute("disabled", "");
        } else {
          el.removeAttribute("disabled");
        }
        continue;
      }
      if (key === "checked") {
        el.checked = Boolean(val);
        continue;
      }
      if (key === "selected") {
        el.selected = Boolean(val);
        continue;
      }
      if (key === "hidden") {
        el.hidden = Boolean(val);
        continue;
      }
      if (key === "multiple") {
        el.multiple = Boolean(val);
        continue;
      }
      if (key === "controls") {
        el.controls = Boolean(val);
        continue;
      }
      if (key === "readOnly" || key === "readonly") {
        el.readOnly = Boolean(val);
        continue;
      }
      if (key.startsWith("aria-")) {
        if (val == null) el.removeAttribute(key);
        else el.setAttribute(key, String(val));
        continue;
      }
      if (val === true) {
        el.setAttribute(key, "");
      } else if (val === false || val == null) {
        el.removeAttribute(key);
      } else {
        el.setAttribute(key, String(val));
      }
    }
  }
  function append(parent, children) {
    if (children == null || typeof children === "boolean") return;
    if (Array.isArray(children)) {
      for (const item of children) {
        append(parent, item);
      }
      return;
    }
    if (children instanceof Node) {
      parent.appendChild(children);
      return;
    }
    parent.appendChild(document.createTextNode(String(children)));
  }
  function clear(el) {
    el.replaceChildren();
  }
  function h(tag2, attrs, children) {
    const el = document.createElement(tag2);
    if (attrs) applyAttrs(el, attrs);
    if (children !== void 0) append(el, children);
    return el;
  }
  function svgEl(tag2, attrs, children) {
    const el = document.createElementNS(SVG_NS, tag2);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v != null) el.setAttribute(k, String(v));
      }
    }
    if (children !== void 0) append(el, children);
    return el;
  }
  function isEditableTarget(target) {
    if (!(target instanceof HTMLElement)) return false;
    const tag2 = target.tagName;
    return tag2 === "INPUT" || tag2 === "TEXTAREA" || tag2 === "SELECT" || target.isContentEditable;
  }
  function isInteractiveControl(target) {
    if (target instanceof Element) {
      return Boolean(target.closest('button, a, [role="separator"]'));
    }
    if (target instanceof Node && target.parentElement) {
      return Boolean(target.parentElement.closest('button, a, [role="separator"]'));
    }
    return false;
  }

  // src/ui/controller/navigation.ts
  function fallbackCopy(text, toast) {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      toast.show("已复制路径");
    } catch {
      toast.show("复制失败，请手动选中路径", { kind: "error" });
    }
    document.body.removeChild(area);
  }
  function ensureCardPadding(canvasEl, canvasView, nodeId) {
    if (!canvasEl) return;
    const li = canvasView.getNodeElement(nodeId);
    if (!li) return;
    const card = li.querySelector(":scope > .node-card");
    if (!card) return;
    const cr = canvasEl.getBoundingClientRect();
    const rect = card.getBoundingClientRect();
    const pad = 8;
    if (rect.bottom > cr.bottom - pad) {
      canvasEl.scrollTop += Math.ceil(rect.bottom - cr.bottom + pad);
    } else if (rect.top < cr.top + pad) {
      canvasEl.scrollTop -= Math.ceil(cr.top + pad - rect.top);
    }
  }
  function gotoNode(store, canvasView, nodeId, opts) {
    if (!store.findNode(nodeId)) return false;
    const loc = store.locate(nodeId);
    if (loc && loc.pageId !== store.viewState.activePage) {
      store.setActivePage(loc.pageId);
    }
    let cursor = loc ? loc.parentId : null;
    while (cursor && store.findNode(cursor)) {
      if (store.isCollapsed(cursor)) {
        store.toggleCollapse(cursor);
      }
      const parentLoc = store.locate(cursor);
      cursor = parentLoc ? parentLoc.parentId : null;
    }
    store.select(nodeId);
    canvasView.centerNode(nodeId);
    canvasView.focusSelectedCard();
    bus.emit("focus-node", { nodeId, from: opts?.from ?? null, center: true });
    return true;
  }
  function gotoAxis(store, canvasView, axisId) {
    const found = store.findAxis(axisId);
    if (!found) return false;
    if (found.page.id !== store.viewState.activePage) {
      store.setActivePage(found.page.id);
    }
    store.select(null, axisId);
    canvasView.centerAxis(axisId);
    bus.emit("focus-axis", { axisId });
    return true;
  }
  function focusSelection(store, canvasView, toast) {
    const nodeId = store.selection.nodeId;
    if (nodeId && store.findNode(nodeId)) {
      return gotoNode(store, canvasView, nodeId);
    }
    const axisId = store.selection.axisId;
    if (axisId && store.findAxis(axisId)) {
      return gotoAxis(store, canvasView, axisId);
    }
    toast.show("请先选中要聚焦的节点或时间轴");
    return false;
  }
  function followLink(store, dialog, toast, canvasView, link2, fromNodeId) {
    if (link2.type === "web") {
      const cleaned = sanitizeWebTarget(link2.target);
      if (!cleaned) {
        toast.show("链接协议不安全或地址无效，已拒绝打开", { kind: "warn" });
        return;
      }
      const url = /^https?:/i.test(cleaned) ? cleaned : `https://${cleaned.replace(/^\/+/, "")}`;
      window.open(url, "_blank", "noopener");
      return;
    }
    if (link2.type === "file") {
      void dialog.open({
        title: "本地路径",
        content: [
          h("p", { class: "dialog-text" }, link2.target),
          h(
            "p",
            { class: "dialog-hint" },
            "浏览器出于安全考虑，不允许网页直接打开本地文件。请复制上面的路径，到资源管理器或对应程序里打开。"
          )
        ],
        actions: [
          { label: "复制路径", value: "copy", primary: true },
          { label: "关闭", value: null }
        ],
        dismissValue: null
      }).then((result) => {
        if (result !== "copy") return;
        const text = link2.target;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard.writeText(text).then(() => {
            toast.show("已复制路径");
          }).catch(() => {
            fallbackCopy(text, toast);
          });
        } else {
          fallbackCopy(text, toast);
        }
      });
      return;
    }
    if (link2.type === "node") {
      if (!gotoNode(store, canvasView, link2.target, { from: fromNodeId ?? null })) {
        toast.show("链接指向的节点已不存在", { kind: "warn" });
      }
      return;
    }
    if (link2.type === "axis") {
      if (!gotoAxis(store, canvasView, link2.target)) {
        toast.show("链接指向的时间轴已不存在", { kind: "warn" });
      }
    }
  }
  function attachNavigationBus(canvasEl, canvasView) {
    const offNode = bus.on("focus-node", (payload) => {
      if (payload.center) {
        canvasView.centerNode(payload.nodeId);
      } else {
        canvasView.scrollToNode(payload.nodeId);
        ensureCardPadding(canvasEl, canvasView, payload.nodeId);
      }
    });
    const offAxis = bus.on("focus-axis", (payload) => {
      canvasView.centerAxis(payload.axisId);
    });
    return () => {
      offNode();
      offAxis();
    };
  }

  // src/ui/controller/context-menus.ts
  function createContextMenus(deps) {
    const { store, menu, toast } = deps;
    let linkClipboard = null;
    function copyNodeLink(nodeId) {
      const node = store.findNode(nodeId);
      if (!node) return;
      linkClipboard = {
        type: "node",
        target: nodeId,
        label: node.title || "未命名节点"
      };
      toast.show("已复制节点链接，在另一个节点上右键选「粘贴节点链接」");
    }
    function pasteNodeLink(targetNodeId) {
      if (!linkClipboard) {
        toast.show("还没有复制节点链接");
        return;
      }
      if (linkClipboard.target === targetNodeId) {
        toast.show("不能链接到节点自己", { kind: "warn" });
        return;
      }
      if (!store.addLink(targetNodeId, linkClipboard)) {
        toast.show("这个节点已经有指向它的链接了", { kind: "warn" });
        return;
      }
      toast.show(`已添加指向「${linkClipboard.label}」的链接`);
    }
    function openNodeContextMenu(ev, nodeId) {
      const node = store.findNode(nodeId);
      if (!node) return;
      let ids = store.selectedIds();
      if (!ids.includes(nodeId)) {
        ids = [nodeId];
      }
      const many = ids.length > 1;
      const hasKids = node.children.length > 0;
      const collapsed = store.isCollapsed(nodeId);
      const items = [
        {
          label: many ? "在后面新增节点" : "在后面新增同级节点",
          hint: "回车",
          onClick: () => deps.addAfter(nodeId)
        },
        {
          label: "在前面插入同级节点",
          onClick: () => deps.addBefore(nodeId)
        },
        {
          label: "新增子节点",
          hint: "Tab",
          onClick: () => deps.addChild(nodeId)
        },
        { separator: true },
        {
          label: many ? `复制 ${ids.length} 个节点` : "复制",
          hint: "Ctrl+C",
          onClick: () => deps.copyNodes(ids)
        },
        {
          label: many ? `剪切 ${ids.length} 个节点` : "剪切",
          hint: "Ctrl+X",
          onClick: () => deps.cutNodes(ids)
        },
        {
          label: many ? `原地复制 ${ids.length} 个节点` : "原地复制",
          hint: "Ctrl+D",
          onClick: () => deps.duplicateNodes(ids)
        },
        {
          label: "复制节点链接",
          onClick: () => copyNodeLink(nodeId)
        },
        {
          label: "粘贴节点链接",
          disabled: !linkClipboard,
          onClick: () => pasteNodeLink(nodeId)
        },
        { separator: true },
        {
          label: "添加图片…",
          onClick: () => deps.requestImportMedia(nodeId, "image")
        },
        {
          label: "添加视频 / 音频…",
          onClick: () => deps.requestImportMedia(nodeId, "av")
        },
        { separator: true },
        {
          label: collapsed ? "展开" : "折叠",
          disabled: !hasKids,
          onClick: () => {
            store.toggleCollapse(nodeId);
          }
        },
        { separator: true },
        {
          label: "在后面粘贴",
          hint: "Ctrl+V",
          disabled: !store.clipboard,
          onClick: () => deps.pasteAt({ nodeId })
        },
        {
          label: "移入游离区（当前页）",
          onClick: () => {
            store.moveNodes(ids, store.unfiledId(store.activePage().id), Number.MAX_SAFE_INTEGER);
          }
        },
        {
          label: "移入游离区（项目全局）",
          onClick: () => {
            store.moveNodes(ids, "unfiled:__global__", Number.MAX_SAFE_INTEGER);
          }
        },
        { separator: true },
        {
          label: many ? `删除 ${ids.length} 个节点` : "删除",
          hint: "Delete",
          danger: true,
          onClick: () => deps.deleteNodes(ids)
        }
      ];
      menu.open(ev.clientX, ev.clientY, items);
    }
    function openAxisContextMenu(ev, axisId) {
      const found = store.findAxis(axisId);
      if (!found) return;
      const isFav = store.isFavoriteAxis(axisId);
      const items = [
        {
          label: "在末尾新增节点",
          onClick: () => {
            store.addNodeToAxis(axisId);
          }
        },
        {
          label: "在末尾粘贴",
          hint: "Ctrl+V",
          disabled: !store.clipboard,
          onClick: () => deps.pasteAt({ axisId })
        },
        { separator: true },
        {
          label: "重命名",
          onClick: () => deps.renameAxis(axisId)
        },
        {
          label: isFav ? "取消收藏" : "收藏时间轴",
          onClick: () => {
            const nowFav = store.toggleFavoriteAxis(axisId);
            toast.show(nowFav ? `已收藏时间轴「${found.axis.title || "未命名时间轴"}」` : "已取消收藏");
          }
        },
        { separator: true },
        {
          label: "删除时间轴",
          danger: true,
          disabled: found.page.axes.length <= 1,
          onClick: () => deps.deleteAxis(axisId)
        }
      ];
      menu.open(ev.clientX, ev.clientY, items);
    }
    function openPageTabContextMenu(ev, pageId) {
      const page = store.findPage(pageId);
      if (!page) return;
      const onlyOnePage = store.project.pages.length <= 1;
      const items = [
        {
          label: "重命名页面",
          onClick: () => deps.renamePage(pageId)
        },
        {
          label: "新增页面",
          onClick: () => {
            store.addPage();
          }
        },
        { separator: true },
        {
          label: "删除页面",
          danger: true,
          disabled: onlyOnePage,
          onClick: () => deps.deletePage(pageId)
        }
      ];
      menu.open(ev.clientX, ev.clientY, items);
    }
    function openCanvasContextMenu(ev) {
      const page = store.activePage();
      const firstAxisId = page.axes[0]?.id;
      const items = [
        {
          label: "新增时间轴",
          onClick: () => {
            store.addAxis(page.id);
          }
        },
        {
          label: "新增游离节点（当前页）",
          onClick: () => {
            store.addUnfiled(page.id);
          }
        },
        {
          label: "新增游离节点（项目全局）",
          onClick: () => {
            store.addGlobalUnfiled();
          }
        },
        {
          label: "新增页面",
          onClick: () => {
            store.addPage();
          }
        },
        { separator: true },
        {
          label: "全部选中",
          hint: "Ctrl+A",
          onClick: () => {
            store.selectAll();
          }
        },
        {
          label: "在主时间轴末尾粘贴",
          hint: "Ctrl+V",
          disabled: !store.clipboard || !firstAxisId,
          onClick: () => {
            if (firstAxisId) deps.pasteAt({ axisId: firstAxisId });
          }
        }
      ];
      menu.open(ev.clientX, ev.clientY, items);
    }
    return {
      get linkClipboard() {
        return linkClipboard;
      },
      copyNodeLink,
      pasteNodeLink,
      openNodeContextMenu,
      openAxisContextMenu,
      openPageTabContextMenu,
      openCanvasContextMenu
    };
  }

  // src/ui/controller/keyboard-paste.ts
  var NAV_KEY_BY_ACTION = {
    "canvas.prev": "ArrowUp",
    "canvas.next": "ArrowDown",
    "canvas.first": "Home",
    "canvas.last": "End"
  };
  var INTERACTIVE_BLOCKED_ACTIONS = /* @__PURE__ */ new Set([
    "node.addAfter",
    "node.addChild",
    "node.delete",
    "node.moveUp",
    "node.moveDown"
  ]);
  function attachKeyboardAndPaste(deps) {
    const { canvasEl, store, canvasView, dialog, toast, menu, searchModal } = deps;
    function setAlt(on) {
      const active = Boolean(on);
      if (document.body.classList.contains("is-alt") === active) return;
      document.body.classList.toggle("is-alt", active);
    }
    function canvasHasFocus() {
      const active = document.activeElement;
      if (!active || active === document.body) return true;
      return canvasEl.contains(active);
    }
    function moveSelectedByKeyboard(delta) {
      const ids = store.selectedIds();
      if (ids.length === 0) return false;
      const tops = store.topmost(ids);
      const firstId = tops[0];
      if (!firstId) return false;
      const loc = store.locate(firstId);
      if (!loc) return false;
      const sameContainer = tops.every((id) => {
        const l = store.locate(id);
        return Boolean(l && l.list === loc.list);
      });
      if (!sameContainer) {
        toast.show("选中的节点不在同一个位置，没法整批上下移", { kind: "warn" });
        return false;
      }
      const indices = tops.map((id) => store.locate(id).index);
      const from = Math.min(...indices);
      const to = Math.max(...indices);
      if (delta < 0 && from === 0) {
        toast.show("已经在最前面了");
        return false;
      }
      if (delta > 0 && to === loc.list.length - 1) {
        toast.show("已经在最后面了");
        return false;
      }
      const containerId = loc.parentId ?? loc.axisId ?? store.unfiledId(loc.pageId);
      if (!containerId) return false;
      const index = delta < 0 ? from - 1 : to + 2;
      const moved = store.moveNodes(tops, containerId, index);
      if (moved && store.selection.nodeId) {
        bus.emit("focus-node", { nodeId: store.selection.nodeId });
      }
      return moved;
    }
    function navigateCanvas(key) {
      const order = store.pageOrder();
      if (order.length === 0) return false;
      const current2 = store.selection.nodeId;
      const at = current2 ? order.indexOf(current2) : -1;
      let next;
      if (key === "Home") {
        next = order[0];
      } else if (key === "End") {
        next = order[order.length - 1];
      } else if (at < 0) {
        next = order[0];
      } else {
        const step = key === "ArrowUp" ? -1 : 1;
        const to = at + step;
        if (to < 0 || to >= order.length) {
          toast.show(step < 0 ? "已经是第一个节点" : "已经是最后一个节点");
          return false;
        }
        next = order[to];
      }
      if (!next) return false;
      store.select(next);
      canvasView.focusSelectedCard();
      canvasView.scrollToNode(next);
      return true;
    }
    function onAltKeyDownCapture(ev) {
      if (ev.key === "Alt") {
        setAlt(true);
        ev.preventDefault();
      } else if (!ev.altKey) {
        setAlt(false);
      }
    }
    function onAltKeyUpCapture(ev) {
      if (ev.key !== "Alt") return;
      setAlt(false);
      ev.preventDefault();
    }
    function onWindowBlur() {
      setAlt(false);
    }
    function onPointerAltSync(ev) {
      if ("altKey" in ev) {
        setAlt(Boolean(ev.altKey));
      }
    }
    function onKeyDown(ev) {
      if (dialog.openCount > 0 || searchModal.isOpen || menu.isOpen || deps.isOverlayOpen()) {
        return;
      }
      const action = matchShortcutAction(ev, deps.getShortcuts());
      if (deps.isPrintOpen()) {
        if (ev.key === "Escape") {
          ev.preventDefault();
          deps.closePrint();
        } else if (action === "print.open") {
          ev.preventDefault();
          deps.printNow();
        }
        return;
      }
      if (!action) {
        if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
          const keyMatch = /^[1-9]$/.exec(ev.key);
          const codeMatch = /^(?:Digit|Numpad)([1-9])$/.exec(ev.code);
          const digitStr = keyMatch?.[0] ?? codeMatch?.[1];
          if (digitStr) {
            ev.preventDefault();
            setAlt(false);
            deps.onAction.gotoFavoriteByIndex(Number(digitStr) - 1);
            return;
          }
        }
        return;
      }
      if (action === "project.save") {
        ev.preventDefault();
        deps.onAction.saveProject();
        return;
      }
      if (action === "project.saveAs") {
        ev.preventDefault();
        deps.onAction.saveProjectAs();
        return;
      }
      if (action === "project.open") {
        ev.preventDefault();
        deps.onAction.openProject();
        return;
      }
      if (action === "drafts.open") {
        ev.preventDefault();
        deps.onAction.openDrafts();
        return;
      }
      if (action === "print.open") {
        ev.preventDefault();
        deps.onAction.openPrint();
        return;
      }
      if (action === "project.new") {
        ev.preventDefault();
        deps.onAction.newProject();
        return;
      }
      if (action === "search.open") {
        ev.preventDefault();
        searchModal.toggle();
        return;
      }
      if (action === "canvas.focus") {
        ev.preventDefault();
        deps.onAction.focusSelection();
        return;
      }
      if (action === "help.open") {
        ev.preventDefault();
        deps.onAction.openHelp();
        return;
      }
      if (action === "zoom.in") {
        ev.preventDefault();
        canvasView.zoom.zoomIn();
        return;
      }
      if (action === "zoom.out") {
        ev.preventDefault();
        canvasView.zoom.zoomOut();
        return;
      }
      if (action === "zoom.reset") {
        ev.preventDefault();
        canvasView.zoom.reset();
        return;
      }
      if (isEditableTarget(ev.target)) {
        return;
      }
      if (action === "edit.undo") {
        ev.preventDefault();
        deps.onAction.undo();
        return;
      }
      if (action === "edit.redo") {
        ev.preventDefault();
        deps.onAction.redo();
        return;
      }
      if (action === "edit.selectAll") {
        ev.preventDefault();
        store.selectAll();
        return;
      }
      if (action === "edit.copy") {
        ev.preventDefault();
        deps.onAction.copy();
        return;
      }
      if (action === "edit.cut") {
        ev.preventDefault();
        deps.onAction.cut();
        return;
      }
      if (action === "edit.duplicate") {
        ev.preventDefault();
        deps.onAction.duplicate();
        return;
      }
      const nodeId = store.selection.nodeId;
      if (action === "selection.clear") {
        if (nodeId || store.selection.axisId) {
          store.select(null);
        }
        return;
      }
      if (action === "node.moveUp" || action === "node.moveDown") {
        if (isInteractiveControl(ev.target)) return;
        ev.preventDefault();
        if (nodeId && store.findNode(nodeId)) {
          moveSelectedByKeyboard(action === "node.moveUp" ? -1 : 1);
        }
        return;
      }
      const navKey = NAV_KEY_BY_ACTION[action];
      if (navKey && canvasHasFocus()) {
        ev.preventDefault();
        navigateCanvas(navKey);
        return;
      }
      if (!nodeId || !store.findNode(nodeId)) return;
      if (INTERACTIVE_BLOCKED_ACTIONS.has(action) && isInteractiveControl(ev.target)) {
        return;
      }
      if (action === "node.addAfter") {
        ev.preventDefault();
        deps.onAction.addAfter(nodeId);
      } else if (action === "node.addChild") {
        ev.preventDefault();
        deps.onAction.addChild(nodeId);
      } else if (action === "node.delete") {
        ev.preventDefault();
        deps.onAction.removeSelected();
      }
    }
    function applyTextPasteToNode(targetId, classified) {
      const node = store.findNode(targetId);
      if (!node) return "";
      if (classified.kind === "nodes") {
        if (!store.clipboard) return "剪贴板里没有可粘贴的节点";
        const before = node.children.length;
        const result = store.paste({ nodeId: targetId, asChild: true });
        if (!result) return "没有可以粘贴的位置";
        const after = store.findNode(targetId)?.children.length ?? before;
        if (after <= before) return "没有粘进来";
        return `已粘贴 ${after - before} 个节点作为子节点`;
      }
      if (classified.kind === "url") {
        store.addLink(targetId, { type: "web", target: classified.url, label: "" });
        return "已添加网页链接";
      }
      if (classified.kind === "path") {
        store.addLink(targetId, { type: "file", target: classified.path, label: "" });
        return "已添加本地文件链接";
      }
      if (classified.kind === "outline") {
        const result = applyParsedOutlineToStore(store, targetId, classified.rows);
        return `已按大纲新建 ${result.count} 个节点`;
      }
      const existing = node.body ? `${node.body.replace(/\s*$/, "")}
` : "";
      store.setField(targetId, "body", existing + classified.text, "action");
      return "文字已放进正文";
    }
    async function handlePasteEvent(ev) {
      if (dialog.openCount > 0 || searchModal.isOpen || deps.isOverlayOpen() || deps.isPrintOpen()) {
        return false;
      }
      if (isEditableTarget(ev.target)) return false;
      const dt = ev.clipboardData;
      if (!dt) return false;
      const selectedId = store.selection.nodeId;
      const onCanvas = Boolean(selectedId && store.findNode(selectedId));
      const mediaFiles = Array.from(dt.files ?? []).filter((f) => mediaKindOfFile(f) !== "other");
      if (mediaFiles.length > 0) {
        ev.preventDefault();
        if (!deps.onAction.hasMediaImporter()) {
          toast.show("媒体文件导入功能将在后续阶段启用", { kind: "warn" });
          return true;
        }
        if (!onCanvas) {
          const newId = store.addUnfiled(store.activePage().id);
          if (!newId) return false;
          const msg2 = await deps.onAction.importMediaFiles(newId, mediaFiles);
          toast.show(
            msg2 ? `${msg2}（已放进「未归类」，拖到时间轴上即可归类）` : "已新建一个未归类节点",
            { kind: "warn" }
          );
          return true;
        }
        const msg = await deps.onAction.importMediaFiles(selectedId, mediaFiles);
        toast.show(msg || "已粘贴");
        return true;
      }
      let plain = "";
      try {
        plain = dt.getData("text/plain") || "";
      } catch {
        plain = "";
      }
      const classified = classifyPasteText(plain);
      if (classified.kind === "none") return false;
      ev.preventDefault();
      if (classified.kind === "nodes" && !store.clipboard) {
        toast.show("剪贴板里没有可粘贴的节点");
        return true;
      }
      if (!onCanvas) {
        const pageId = store.activePage().id;
        const newId = store.addUnfiled(pageId);
        if (!newId) return false;
        const message2 = applyTextPasteToNode(newId, classified);
        toast.show(
          message2 ? `${message2}（已放进「未归类」，拖到时间轴上即可归类）` : "已新建一个未归类节点",
          { kind: "warn" }
        );
        return true;
      }
      const message = applyTextPasteToNode(selectedId, classified);
      toast.show(message || "没有可粘贴的内容", { kind: message ? "info" : "warn" });
      return true;
    }
    function onPasteCapture(ev) {
      void handlePasteEvent(ev);
    }
    document.addEventListener("keydown", onAltKeyDownCapture, true);
    document.addEventListener("keyup", onAltKeyUpCapture, true);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("mousemove", onPointerAltSync, true);
    document.addEventListener("mousedown", onPointerAltSync, true);
    document.addEventListener("wheel", onPointerAltSync, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("paste", onPasteCapture, true);
    function destroy() {
      document.removeEventListener("keydown", onAltKeyDownCapture, true);
      document.removeEventListener("keyup", onAltKeyUpCapture, true);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("mousemove", onPointerAltSync, true);
      document.removeEventListener("mousedown", onPointerAltSync, true);
      document.removeEventListener("wheel", onPointerAltSync, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("paste", onPasteCapture, true);
      setAlt(false);
    }
    return {
      moveSelectedByKeyboard,
      navigateCanvas,
      handlePasteEvent,
      destroy
    };
  }

  // src/ui/canvas/zoom.ts
  var MIN_SCALE = 0.3;
  var MAX_SCALE = 2.5;
  var SCALE_STEP = 0.1;
  function clampScale(value) {
    const next = Math.round(value * 100) / 100;
    return Math.max(MIN_SCALE, Math.min(MAX_SCALE, next));
  }
  function createZoomController(canvasEl, panelEl, onChange) {
    let scale = 1;
    let sizer = null;
    let stage = null;
    function ensureLayers() {
      if (sizer && stage && sizer.parentNode === canvasEl && stage.parentNode === sizer) {
        return { sizer, stage };
      }
      const existingSizer = canvasEl.querySelector(":scope > .canvas-sizer");
      const existingStage = existingSizer?.querySelector(":scope > .canvas-stage") ?? null;
      if (existingSizer && existingStage) {
        sizer = existingSizer;
        stage = existingStage;
        stage.style.transformOrigin = "0 0";
        return { sizer, stage };
      }
      sizer = h("div", { class: "canvas-sizer" });
      stage = h("div", { class: "canvas-stage", style: { transformOrigin: "0 0" } });
      sizer.appendChild(stage);
      canvasEl.replaceChildren(sizer);
      return { sizer, stage };
    }
    function syncSizer() {
      const layers = ensureLayers();
      const content = layers.stage.firstElementChild;
      const host = content instanceof HTMLElement ? content : layers.stage;
      const width = host.offsetWidth;
      const height = host.offsetHeight;
      layers.sizer.style.width = `${Math.ceil(width * scale)}px`;
      layers.sizer.style.height = `${Math.ceil(height * scale)}px`;
      layers.stage.style.transformOrigin = "0 0";
      layers.stage.style.transform = scale === 1 ? "" : `scale(${scale})`;
      canvasEl.dataset.scale = String(scale);
    }
    function set2(value) {
      const next = clampScale(value);
      if (next === scale) return scale;
      scale = next;
      syncSizer();
      onChange?.(scale);
      return scale;
    }
    function get2() {
      return scale;
    }
    function zoomIn() {
      return set2(scale + SCALE_STEP);
    }
    function zoomOut() {
      return set2(scale - SCALE_STEP);
    }
    function reset() {
      return set2(1);
    }
    function fit() {
      const layers = ensureLayers();
      const content = layers.stage.firstElementChild;
      if (!(content instanceof HTMLElement)) return set2(1);
      const width = content.offsetWidth;
      const height = content.offsetHeight;
      if (!width || !height) return set2(1);
      const style = getComputedStyle(canvasEl);
      const padX = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
      const padY = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
      const availW = canvasEl.clientWidth - padX;
      const availH = canvasEl.clientHeight - padY;
      if (availW <= 0 || availH <= 0) return scale;
      const ratio = Math.min(availW / width, availH / height);
      return set2(ratio >= 1 ? 1 : ratio);
    }
    function altWheelToHorizontal(event) {
      if (!event.altKey) return;
      const target = event.currentTarget;
      if (!(target instanceof HTMLElement)) return;
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      event.preventDefault();
      if (!delta) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? target.clientWidth : 1;
      target.scrollLeft += delta * unit;
    }
    canvasEl.addEventListener("wheel", altWheelToHorizontal, { passive: false });
    panelEl?.addEventListener("wheel", altWheelToHorizontal, { passive: false });
    syncSizer();
    function destroy() {
      canvasEl.removeEventListener("wheel", altWheelToHorizontal);
      panelEl?.removeEventListener("wheel", altWheelToHorizontal);
    }
    return {
      get: get2,
      set: set2,
      zoomIn,
      zoomOut,
      reset,
      fit,
      syncSizer,
      ensureLayers,
      destroy,
      MIN_SCALE,
      MAX_SCALE
    };
  }

  // src/ui/canvas/connectors.ts
  var CORNER_RADIUS = 12;
  var COT60 = 1 / Math.sqrt(3);
  function buildConnectorPath(style, x1, y1, x2, y2, vertical) {
    const f = (n) => Math.round(n * 10) / 10;
    const a1 = vertical ? x1 : y1;
    const c1 = vertical ? y1 : x1;
    const a2 = vertical ? x2 : y2;
    const c2 = vertical ? y2 : x2;
    const p = (a, c) => vertical ? `${f(a)} ${f(c)}` : `${f(c)} ${f(a)}`;
    const mid = (a1 + a2) / 2;
    const across = c2 - c1;
    if (style === "straight") {
      return `M${p(a1, c1)}L${p(a2, c2)}`;
    }
    if (style === "curve") {
      return `M${p(a1, c1)}C${p(mid, c1)} ${p(mid, c2)} ${p(a2, c2)}`;
    }
    if (style === "orthogonal") {
      return `M${p(a1, c1)}L${p(mid, c1)}L${p(mid, c2)}L${p(a2, c2)}`;
    }
    const r = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(across) / 2, Math.abs(a2 - a1) / 2));
    const s = across >= 0 ? 1 : -1;
    return `M${p(a1, c1)}L${p(mid - r, c1)}Q${p(mid, c1)} ${p(mid, c1 + s * r)}L${p(mid, c2 - s * r)}Q${p(mid, c2)} ${p(mid + r, c2)}L${p(a2, c2)}`;
  }
  function buildVerticalGroupPath(style, x1, y1, children) {
    if (children.length === 0) return "";
    const f = (n) => Math.round(n * 10) / 10;
    if (children.length === 1 && Math.abs(children[0].y2 - y1) < 1) {
      return `M${f(x1)} ${f(y1)}L${f(children[0].x2)} ${f(children[0].y2)}`;
    }
    const minX2 = Math.min(...children.map((c) => c.x2));
    const dx = Math.max(0, minX2 - x1);
    if (style === "straight") {
      const stemX = x1 + Math.round(dx * 0.38);
      const parts2 = [`M${f(x1)} ${f(y1)}L${f(stemX)} ${f(y1)}`];
      for (let i = 0; i < children.length; i++) {
        const { x2, y2 } = children[i];
        if (Math.abs(y2 - y1) < 1) {
          parts2.push(`M${f(stemX)} ${f(y1)}L${f(x2)} ${f(y2)}`);
        } else {
          const lead = Math.round(Math.max(6, (x2 - stemX) * 0.32));
          const elbowX = Math.max(stemX, x2 - lead);
          parts2.push(`M${f(stemX)} ${f(y1)}L${f(elbowX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
        }
      }
      return parts2.join("");
    }
    if (style === "curve") {
      const stemX = x1 + Math.min(12, Math.round(dx * 0.28));
      const parts2 = [];
      if (stemX > x1) {
        parts2.push(`M${f(x1)} ${f(y1)}L${f(stemX)} ${f(y1)}`);
      }
      for (let i = 0; i < children.length; i++) {
        const { x2, y2 } = children[i];
        if (Math.abs(y2 - y1) < 1) {
          parts2.push(`M${f(stemX)} ${f(y1)}L${f(x2)} ${f(y2)}`);
        } else {
          const midX = (stemX + x2) / 2;
          parts2.push(`M${f(stemX)} ${f(y1)}C${f(midX)} ${f(y1)} ${f(midX)} ${f(y2)} ${f(x2)} ${f(y2)}`);
        }
      }
      return parts2.join("");
    }
    if (style === "orthogonal") {
      const trunkX2 = x1 + Math.round(dx * 0.54);
      let busTop2 = y1;
      let busBottom2 = y1;
      for (let i = 0; i < children.length; i++) {
        const y2 = children[i].y2;
        if (y2 < busTop2) busTop2 = y2;
        if (y2 > busBottom2) busBottom2 = y2;
      }
      const parts2 = [`M${f(x1)} ${f(y1)}L${f(trunkX2)} ${f(y1)}`];
      if (busBottom2 > busTop2) {
        parts2.push(`M${f(trunkX2)} ${f(busTop2)}L${f(trunkX2)} ${f(busBottom2)}`);
      }
      for (let i = 0; i < children.length; i++) {
        const { x2, y2 } = children[i];
        parts2.push(`M${f(trunkX2)} ${f(y2)}L${f(x2)} ${f(y2)}`);
      }
      return parts2.join("");
    }
    const trunkX = x1 + Math.round(dx * 0.54);
    const parts = [`M${f(x1)} ${f(y1)}L${f(trunkX)} ${f(y1)}`];
    let busTop = y1;
    let busBottom = y1;
    for (let i = 0; i < children.length; i++) {
      const { x2, y2 } = children[i];
      if (Math.abs(y2 - y1) < 1) {
        parts.push(`M${f(trunkX)} ${f(y1)}L${f(x2)} ${f(y2)}`);
      } else {
        const s = y2 > y1 ? 1 : -1;
        const r = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(y2 - y1), Math.abs(x2 - trunkX)));
        const turnY = y2 - s * r;
        if (turnY < busTop) busTop = turnY;
        if (turnY > busBottom) busBottom = turnY;
        parts.push(
          `M${f(trunkX)} ${f(turnY)}Q${f(trunkX)} ${f(y2)} ${f(trunkX + r)} ${f(y2)}L${f(x2)} ${f(y2)}`
        );
      }
    }
    if (busBottom > busTop) {
      parts.push(`M${f(trunkX)} ${f(busTop)}L${f(trunkX)} ${f(busBottom)}`);
    }
    return parts.join("");
  }
  function directCardOf(el) {
    if (!el) return null;
    for (let i = 0; i < el.children.length; i++) {
      const child = el.children[i];
      if (child instanceof HTMLElement && child.classList.contains("node-card")) {
        return child;
      }
    }
    return null;
  }
  function buildHorizontalRootGroupPath(style, side, trunkX, startY, children) {
    if (children.length === 0) return "";
    const f = (n) => Math.round(n * 10) / 10;
    const s = side === "down" ? 1 : -1;
    if (style === "orthogonal") {
      const farY = side === "down" ? Math.max(...children.map((c) => c.y2)) : Math.min(...children.map((c) => c.y2));
      const parts2 = [`M${f(trunkX)} ${f(startY)}L${f(trunkX)} ${f(farY)}`];
      for (let i = 0; i < children.length; i++) {
        const { x2, y2 } = children[i];
        parts2.push(`M${f(trunkX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
      }
      return parts2.join("");
    }
    const parts = [];
    let endTurnY = startY;
    for (let i = 0; i < children.length; i++) {
      const { x2, y2 } = children[i];
      const r = Math.max(0, Math.min(CORNER_RADIUS, Math.abs(y2 - startY), Math.abs(x2 - trunkX)));
      const turnY = y2 - s * r;
      if (side === "down" ? turnY > endTurnY : turnY < endTurnY) {
        endTurnY = turnY;
      }
      if (r > 0) {
        parts.push(
          `M${f(trunkX)} ${f(turnY)}Q${f(trunkX)} ${f(y2)} ${f(trunkX + r)} ${f(y2)}L${f(x2)} ${f(y2)}`
        );
      } else {
        parts.push(`M${f(trunkX)} ${f(y2)}L${f(x2)} ${f(y2)}`);
      }
    }
    if (Math.abs(endTurnY - startY) > 0.1) {
      parts.unshift(`M${f(trunkX)} ${f(startY)}L${f(trunkX)} ${f(endTurnY)}`);
    }
    return parts.join("");
  }
  function createConnectors(canvasEl, store, getScale, beforeDraw) {
    let svg = null;
    let observer = null;
    let frame = 0;
    let destroyed = false;
    function ensureSvg(host) {
      if (svg && svg.parentNode === host) return svg;
      svg = svgEl("svg", { class: "links connectors", "aria-hidden": "true" });
      host.insertBefore(svg, host.firstChild);
      return svg;
    }
    function drawAxis(targetSvg, frag, axisEl, vertical, style, ox, oy, scale) {
      void targetSvg;
      const lists = axisEl.querySelectorAll(".node-children");
      for (let i = 0; i < lists.length; i++) {
        const list2 = lists[i];
        const parentLi = list2.parentElement;
        const parentCard = directCardOf(parentLi);
        if (!parentLi || !parentCard) continue;
        const color = parentLi.style.getPropertyValue("--branch").trim() || "#cccccc";
        const pr = parentCard.getBoundingClientRect();
        const x1 = ((vertical ? pr.right : pr.left + pr.width / 2) - ox) / scale;
        const y1 = ((vertical ? pr.top + pr.height / 2 : pr.bottom) - oy) / scale;
        if (vertical) {
          const children = [];
          for (let j = 0; j < list2.children.length; j++) {
            const li = list2.children[j];
            if (!li.classList.contains("node")) continue;
            const card = directCardOf(li);
            if (!card) continue;
            const cr = card.getBoundingClientRect();
            children.push({
              x2: (cr.left - ox) / scale,
              y2: (cr.top + cr.height / 2 - oy) / scale
            });
          }
          if (children.length > 0) {
            frag.appendChild(
              svgEl("path", {
                class: "link",
                d: buildVerticalGroupPath(style, x1, y1, children),
                stroke: color,
                "stroke-width": 2,
                fill: "none"
              })
            );
          }
          continue;
        }
        for (let j = 0; j < list2.children.length; j++) {
          const li = list2.children[j];
          if (!li.classList.contains("node")) continue;
          const card = directCardOf(li);
          if (!card) continue;
          const cr = card.getBoundingClientRect();
          const x2 = ((vertical ? cr.left : cr.left + cr.width / 2) - ox) / scale;
          const y2 = ((vertical ? cr.top + cr.height / 2 : cr.top) - oy) / scale;
          frag.appendChild(
            svgEl("path", {
              class: "link",
              d: buildConnectorPath(style, x1, y1, x2, y2, vertical),
              stroke: color,
              "stroke-width": 2,
              fill: "none"
            })
          );
        }
      }
    }
    function drawHorizontalAxis(frag, axisEl, style, ox, oy, scale) {
      const f = (n) => Math.round(n * 10) / 10;
      const bodyEl = axisEl.querySelector(":scope > .axis-body");
      const headEl = axisEl.querySelector(":scope > .axis-head");
      if (!bodyEl) return;
      const rootLis = Array.from(bodyEl.querySelectorAll(":scope > li.node-root"));
      if (headEl && rootLis.length > 0) {
        const hr2 = headEl.getBoundingClientRect();
        const headRight = (hr2.right - ox) / scale;
        const axisSpineY = parseFloat(axisEl.dataset.spineY || "");
        const axisRect = axisEl.getBoundingClientRect();
        const spineY = Number.isFinite(axisSpineY) ? (axisRect.top - oy) / scale + axisSpineY : (hr2.top + hr2.height / 2 - oy) / scale;
        let prevRight = headRight;
        for (let i = 0; i < rootLis.length; i++) {
          const rootLi = rootLis[i];
          const card = directCardOf(rootLi);
          if (!card) continue;
          const cr = card.getBoundingClientRect();
          const currLeft = (cr.left - ox) / scale;
          const currRight = (cr.right - ox) / scale;
          const color = rootLi.style.getPropertyValue("--branch").trim() || "#cccccc";
          if (currLeft > prevRight) {
            const span = currLeft - prevRight;
            const gap = Math.min(10, Math.max(2, span * 0.2));
            const sx1 = prevRight + gap;
            const sx2 = currLeft - gap;
            if (sx2 > sx1) {
              frag.appendChild(
                svgEl("path", {
                  class: "link link-axis-seg",
                  d: `M${f(sx1)} ${f(spineY)}L${f(sx2)} ${f(spineY)}`,
                  stroke: color,
                  "stroke-width": 2,
                  fill: "none"
                })
              );
            }
          }
          prevRight = currRight;
        }
      }
      for (let i = 0; i < rootLis.length; i++) {
        const rootLi = rootLis[i];
        const list2 = rootLi.querySelector(":scope > .node-children");
        const parentCard = directCardOf(rootLi);
        if (!list2 || !parentCard) continue;
        const side = rootLi.dataset.branchSide === "up" ? "up" : "down";
        const color = rootLi.style.getPropertyValue("--branch").trim() || "#cccccc";
        const pr = parentCard.getBoundingClientRect();
        const trunkX = (pr.left + pr.width / 2 - ox) / scale;
        const startY = ((side === "down" ? pr.bottom : pr.top) - oy) / scale;
        const children = [];
        for (let j = 0; j < list2.children.length; j++) {
          const li = list2.children[j];
          if (!li.classList.contains("node")) continue;
          const card = directCardOf(li);
          if (!card) continue;
          const cr = card.getBoundingClientRect();
          children.push({
            x2: (cr.left - ox) / scale,
            y2: (cr.top + cr.height / 2 - oy) / scale
          });
        }
        if (children.length > 0) {
          frag.appendChild(
            svgEl("path", {
              class: "link",
              d: buildHorizontalRootGroupPath(style, side, trunkX, startY, children),
              stroke: color,
              "stroke-width": 2,
              fill: "none"
            })
          );
        }
      }
      const lists = axisEl.querySelectorAll(".node-children");
      for (let i = 0; i < lists.length; i++) {
        const list2 = lists[i];
        const parentLi = list2.parentElement;
        if (!parentLi || parentLi.classList.contains("node-root")) continue;
        const parentCard = directCardOf(parentLi);
        if (!parentCard) continue;
        const color = parentLi.style.getPropertyValue("--branch").trim() || "#cccccc";
        const pr = parentCard.getBoundingClientRect();
        const x1 = (pr.right - ox) / scale;
        const y1 = (pr.top + pr.height / 2 - oy) / scale;
        const children = [];
        for (let j = 0; j < list2.children.length; j++) {
          const li = list2.children[j];
          if (!li.classList.contains("node")) continue;
          const card = directCardOf(li);
          if (!card) continue;
          const cr = card.getBoundingClientRect();
          children.push({
            x2: (cr.left - ox) / scale,
            y2: (cr.top + cr.height / 2 - oy) / scale
          });
        }
        if (children.length > 0) {
          frag.appendChild(
            svgEl("path", {
              class: "link",
              d: buildVerticalGroupPath(style, x1, y1, children),
              stroke: color,
              "stroke-width": 2,
              fill: "none"
            })
          );
        }
      }
    }
    function drawFishboneAxis(frag, axisEl, ox, oy, scale) {
      const f = (n) => Math.round(n * 10) / 10;
      const headEl = axisEl.querySelector(":scope > .axis-head");
      const bodyEl = axisEl.querySelector(":scope > .axis-body");
      if (!headEl || !bodyEl) return;
      const axisRect = axisEl.getBoundingClientRect();
      const axisOffsetX = (axisRect.left - ox) / scale;
      const axisOffsetY = (axisRect.top - oy) / scale;
      const hr2 = headEl.getBoundingClientRect();
      const headRight = (hr2.right - ox) / scale;
      const parsedSpineY = parseFloat(axisEl.dataset.spineY || "");
      const spineYHost = Number.isFinite(parsedSpineY) ? axisOffsetY + parsedSpineY : (hr2.top + hr2.height / 2 - oy) / scale;
      const parsedEndX = parseFloat(axisEl.dataset.backboneEndX || "");
      const endXHost = Number.isFinite(parsedEndX) ? axisOffsetX + parsedEndX : (axisRect.right - ox) / scale;
      if (endXHost > headRight) {
        frag.appendChild(
          svgEl("path", {
            class: "link link-fishbone-spine",
            d: `M${f(headRight)} ${f(spineYHost)}L${f(endXHost)} ${f(spineYHost)}`,
            stroke: "#8b9095",
            "stroke-width": 2,
            fill: "none"
          })
        );
      }
      const rootLis = Array.from(bodyEl.querySelectorAll(":scope > li.node-root"));
      for (let i = 0; i < rootLis.length; i++) {
        const rootLi = rootLis[i];
        const color = rootLi.style.getPropertyValue("--branch").trim() || "#cccccc";
        const attachLocalX = parseFloat(rootLi.dataset.ribAttachX || "");
        const tipLocalX = parseFloat(rootLi.dataset.ribTipX || "");
        const tipLocalY = parseFloat(rootLi.dataset.ribTipY || "");
        if (!Number.isFinite(attachLocalX) || !Number.isFinite(tipLocalX) || !Number.isFinite(tipLocalY)) {
          continue;
        }
        const attachX = axisOffsetX + attachLocalX;
        const tipX = axisOffsetX + tipLocalX;
        const tipY = axisOffsetY + tipLocalY;
        frag.appendChild(
          svgEl("path", {
            class: "link link-fishbone-rib",
            d: `M${f(attachX)} ${f(spineYHost)}L${f(tipX)} ${f(tipY)}`,
            stroke: color,
            "stroke-width": 2,
            fill: "none"
          })
        );
        const childrenEl = rootLi.querySelector(":scope > .node-children");
        if (!childrenEl) continue;
        for (let j = 0; j < childrenEl.children.length; j++) {
          const li = childrenEl.children[j];
          if (!li.classList.contains("node")) continue;
          const cCard = directCardOf(li);
          if (!cCard) continue;
          const cr = cCard.getBoundingClientRect();
          const cardLeft = (cr.left - ox) / scale;
          const cy = (cr.top + cr.height / 2 - oy) / scale;
          const ribX = attachX + Math.abs(cy - spineYHost) * COT60;
          if (cardLeft > ribX) {
            frag.appendChild(
              svgEl("path", {
                class: "link link-fishbone-l1",
                d: `M${f(ribX)} ${f(cy)}L${f(cardLeft)} ${f(cy)}`,
                stroke: color,
                "stroke-width": 2,
                fill: "none"
              })
            );
          }
        }
      }
      const lists = axisEl.querySelectorAll(".node-children");
      for (let i = 0; i < lists.length; i++) {
        const list2 = lists[i];
        const parentLi = list2.parentElement;
        if (!parentLi || parentLi.classList.contains("node-root")) continue;
        const parentCard = directCardOf(parentLi);
        if (!parentCard) continue;
        const color = parentLi.style.getPropertyValue("--branch").trim() || "#cccccc";
        const pr = parentCard.getBoundingClientRect();
        const x1 = (pr.right - ox) / scale;
        const y1 = (pr.top + pr.height / 2 - oy) / scale;
        const children = [];
        for (let j = 0; j < list2.children.length; j++) {
          const li = list2.children[j];
          if (!li.classList.contains("node")) continue;
          const card = directCardOf(li);
          if (!card) continue;
          const cr = card.getBoundingClientRect();
          children.push({
            x2: (cr.left - ox) / scale,
            y2: (cr.top + cr.height / 2 - oy) / scale
          });
        }
        if (children.length > 0) {
          frag.appendChild(
            svgEl("path", {
              class: "link",
              d: buildVerticalGroupPath("straight", x1, y1, children),
              stroke: color,
              "stroke-width": 2,
              fill: "none"
            })
          );
        }
      }
    }
    function draw() {
      frame = 0;
      if (destroyed) return;
      beforeDraw?.();
      const host = canvasEl.querySelector(".axes");
      if (!host) return;
      const currentSvg = ensureSvg(host);
      clear(currentSvg);
      const orientation = store.viewState.view;
      const isFishbone = orientation === "fishbone" || canvasEl.dataset.orientation === "fishbone" || host.classList.contains("axes-fishbone");
      const isHorizontal = !isFishbone && (orientation === "horizontal" || canvasEl.dataset.orientation === "horizontal" || host.classList.contains("axes-horizontal"));
      const style = isHorizontal ? effectiveConnectorForView("horizontal", store.viewState.connector) : connectorStyle(store.viewState.connector);
      const base = host.getBoundingClientRect();
      const rawScale = getScale();
      const scale = rawScale > 0 ? rawScale : 1;
      const frag = document.createDocumentFragment();
      const axes = host.querySelectorAll(".axis");
      for (let i = 0; i < axes.length; i++) {
        const axisEl = axes[i];
        if (isFishbone && !axisEl.classList.contains("axis-unfiled")) {
          drawFishboneAxis(frag, axisEl, base.left, base.top, scale);
        } else if (isHorizontal && !axisEl.classList.contains("axis-unfiled")) {
          drawHorizontalAxis(frag, axisEl, style, base.left, base.top, scale);
        } else {
          drawAxis(currentSvg, frag, axisEl, true, isFishbone ? "straight" : style, base.left, base.top, scale);
        }
      }
      currentSvg.appendChild(frag);
      currentSvg.setAttribute("width", String(Math.ceil(host.offsetWidth)));
      currentSvg.setAttribute("height", String(Math.ceil(host.offsetHeight)));
    }
    function schedule() {
      if (destroyed || frame) return;
      frame = requestAnimationFrame(draw);
    }
    function observe() {
      if (observer) observer.disconnect();
      if (destroyed || typeof ResizeObserver === "undefined") return;
      observer = new ResizeObserver(schedule);
      observer.observe(canvasEl);
      const targets = canvasEl.querySelectorAll(".axes, .node-card");
      for (let i = 0; i < targets.length; i++) {
        observer.observe(targets[i]);
      }
    }
    function refresh() {
      if (destroyed) return;
      observe();
      draw();
    }
    window.addEventListener("resize", schedule);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!destroyed) schedule();
      }).catch(() => {
      });
    }
    canvasEl.addEventListener("load", schedule, true);
    function destroy() {
      destroyed = true;
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      window.removeEventListener("resize", schedule);
      canvasEl.removeEventListener("load", schedule, true);
    }
    return { refresh, schedule, destroy };
  }

  // src/ui/canvas/rename.ts
  var isImeComposing = (ev) => ev.isComposing || ev.keyCode === 229;
  function escapeAttrValue(value) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/["\\]/g, "\\$&");
  }
  function createInlineRename(canvasEl, store) {
    let activeFinish = null;
    function findNodeTitleEl(nodeId) {
      return canvasEl.querySelector(
        `li.node[data-node-id="${escapeAttrValue(nodeId)}"] > .node-card > .node-title`
      );
    }
    function findAxisTitleEl(axisId) {
      return canvasEl.querySelector(
        `.axis[data-axis-id="${escapeAttrValue(axisId)}"] > .axis-head > .axis-title`
      );
    }
    function commitActive() {
      return activeFinish ? activeFinish(true) : false;
    }
    function cancelActive() {
      activeFinish?.(false);
    }
    function mountInput(labelEl, initialValue, placeholder, extraStyle, onCommit, onRestore) {
      const parent = labelEl.parentNode;
      if (!parent) return;
      const input = h("input", {
        class: "rename-input",
        type: "text",
        value: initialValue,
        placeholder,
        style: extraStyle
      });
      let done = false;
      function finish(save) {
        if (done) return false;
        done = true;
        if (activeFinish === finish) activeFinish = null;
        const trimmed = input.value.trim();
        const changed = save ? onCommit(trimmed) : false;
        if (input.parentNode) {
          onRestore();
          input.parentNode.replaceChild(labelEl, input);
        }
        return changed;
      }
      input.addEventListener("keydown", (event) => {
        if (isImeComposing(event)) return;
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
        event.stopPropagation();
      });
      input.addEventListener("mousedown", (event) => {
        event.stopPropagation();
      });
      input.addEventListener("click", (event) => {
        event.stopPropagation();
      });
      input.addEventListener("blur", () => {
        finish(true);
      });
      activeFinish = finish;
      parent.replaceChild(input, labelEl);
      input.focus();
      input.select();
    }
    function startNodeRename(nodeId) {
      if (activeFinish) activeFinish(true);
      const node = store.findNode(nodeId);
      const labelEl = findNodeTitleEl(nodeId);
      if (!node || !labelEl || !labelEl.parentNode) return;
      const originalTitle = node.title;
      mountInput(
        labelEl,
        originalTitle,
        "节点标题",
        null,
        (trimmed) => {
          if (trimmed !== originalTitle && store.findNode(nodeId)) {
            return store.setField(nodeId, "title", trimmed, "action");
          }
          return false;
        },
        () => {
          const fresh = store.findNode(nodeId);
          const text = fresh?.title || "未命名节点";
          labelEl.textContent = text;
          labelEl.classList.toggle("is-empty", !fresh?.title);
        }
      );
    }
    function startAxisRename(axisId) {
      if (activeFinish) activeFinish(true);
      const found = store.findAxis(axisId);
      const labelEl = findAxisTitleEl(axisId);
      if (!found || !labelEl || !labelEl.parentNode) return;
      const originalTitle = found.axis.title;
      const widthPx = Math.max(120, Math.ceil(labelEl.offsetWidth + 24));
      mountInput(
        labelEl,
        originalTitle,
        "时间轴名称",
        { width: `${widthPx}px` },
        (trimmed) => {
          if (trimmed !== originalTitle && store.findAxis(axisId)) {
            return store.setAxisTitle(axisId, trimmed, "action");
          }
          return false;
        },
        () => {
          const fresh = store.findAxis(axisId);
          labelEl.textContent = fresh?.axis.title || "未命名时间轴";
        }
      );
    }
    return {
      startNodeRename,
      startAxisRename,
      commitActive,
      cancelActive,
      get isRenaming() {
        return activeFinish !== null;
      }
    };
  }

  // src/ui/canvas/node-card.ts
  var KIND_ICON = {
    image: "▢",
    video: "▶",
    audio: "♪",
    other: "?"
  };
  var KIND_LABEL = {
    image: "图片",
    video: "视频",
    audio: "音频",
    other: "素材"
  };
  var LINK_ICON = {
    web: "🌐",
    node: "↦",
    axis: "⎇",
    file: "📄"
  };
  function nodeColors(color, depth) {
    return {
      "--branch": color,
      "--card-bg": depth === 0 ? color : tint(color, 0.62),
      "--card-fg": shade(color, 0.7)
    };
  }
  function directCardOf2(li) {
    if (!li) return null;
    for (let i = 0; i < li.children.length; i++) {
      const child = li.children[i];
      if (child instanceof HTMLElement && child.classList.contains("node-card")) {
        return child;
      }
    }
    return null;
  }
  function isInteractiveInsideCard(target, card) {
    let el = target instanceof Node ? target : null;
    while (el && el !== card) {
      if (el instanceof Element) {
        const tag2 = el.tagName;
        if (tag2 === "BUTTON" || tag2 === "A" || tag2 === "INPUT" || tag2 === "TEXTAREA" || tag2 === "SELECT") {
          return true;
        }
        if (el.classList.contains("thumb") || el.classList.contains("chip") || el.classList.contains("node-body") || el.classList.contains("rename-input")) {
          return true;
        }
      }
      el = el.parentNode;
    }
    return false;
  }
  function renderMedia(ctx, ref, nodeId) {
    const assetsMap = ctx.store.content.assets;
    const asset = hasOwn(assetsMap, ref.asset) ? assetsMap[ref.asset] : void 0;
    const url = ctx.assets.urlOf(ref.asset);
    const kind = asset ? mediaKind(asset.mime) : "other";
    const box = h("figure", { class: `thumb thumb-${kind}` });
    if (url && kind === "image") {
      box.appendChild(
        h(
          "a",
          {
            class: "thumb-zoom",
            href: url,
            target: "_blank",
            rel: "noopener",
            draggable: false,
            title: "点击放大查看；Ctrl+点击或中键点开新标签页",
            onclick: (event) => {
              event.stopPropagation();
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
              event.preventDefault();
              ctx.hooks.onOpenMediaPreview(ref.asset, nodeId);
            },
            onauxclick: (event) => {
              event.stopPropagation();
            }
          },
          h("img", {
            src: url,
            alt: ref.caption || asset?.name || "",
            draggable: false
          })
        )
      );
    } else if (url && (kind === "video" || kind === "audio")) {
      const assetName = asset?.name || "";
      box.appendChild(
        h(
          "button",
          {
            class: "thumb-play",
            type: "button",
            draggable: false,
            title: `播放预览：${assetName}`,
            onclick: (event) => {
              event.stopPropagation();
              ctx.hooks.onOpenMediaPreview(ref.asset, nodeId);
            }
          },
          [
            h("span", { class: "thumb-play-main" }, [
              h("span", { class: "thumb-play-icon" }, KIND_ICON[kind]),
              h("span", { class: "thumb-play-kind" }, KIND_LABEL[kind]),
              kind === "audio" ? h("span", { class: "thumb-wave", "aria-hidden": "true" }, [
                h("i"),
                h("i"),
                h("i"),
                h("i"),
                h("i"),
                h("i")
              ]) : null
            ]),
            h("span", { class: "thumb-play-name" }, assetName)
          ]
        )
      );
    } else {
      const isPlayable = kind === "video" || kind === "audio";
      const fullName = asset ? asset.name : "素材已不存在";
      const statusText = isPlayable ? `${KIND_LABEL[kind]} · 未关联` : "未关联";
      box.appendChild(
        h(
          "div",
          {
            class: "thumb-missing",
            title: asset ? `${KIND_LABEL[kind]}「${fullName}」需要重新关联` : fullName
          },
          [
            h("span", { class: "thumb-missing-icon" }, KIND_ICON[kind]),
            h("span", { class: "thumb-missing-text" }, statusText),
            asset ? h("span", { class: "thumb-missing-name" }, fullName) : null
          ]
        )
      );
    }
    if (ref.caption) {
      box.appendChild(h("figcaption", null, ref.caption));
    }
    return box;
  }
  function renderLinkChip(ctx, nodeId, link2) {
    const icon = LINK_ICON[link2.type] ?? "🔗";
    const text = link2.label || describeLink(ctx.store.content, link2);
    return h(
      "button",
      {
        class: "chip chip-link",
        type: "button",
        draggable: false,
        title: text,
        onclick: (event) => {
          event.stopPropagation();
          ctx.hooks.onFollowLink(link2, nodeId);
        }
      },
      [h("span", { class: "chip-icon" }, icon), h("span", { class: "chip-text" }, text)]
    );
  }
  function quickAddButton(kind, label, action) {
    return h(
      "button",
      {
        class: `node-add node-add-${kind}`,
        type: "button",
        draggable: false,
        title: label,
        "aria-label": label,
        onmousedown: (event) => {
          event.preventDefault();
        },
        onclick: (event) => {
          event.stopPropagation();
          action();
        }
      },
      "＋"
    );
  }
  function buildNodeCard(ctx, nodeId, depth, inUnfiled = false) {
    const { store } = ctx;
    const node = store.findNode(nodeId);
    if (!node) return null;
    const selection = store.selection;
    const selected = selection.nodeIds.includes(nodeId);
    const primary = selection.nodeId === nodeId;
    const hasChildren = node.children.length > 0;
    const collapsed = store.isCollapsed(nodeId);
    const label = (node.title || "未命名节点") + (node.time ? `，${node.time}` : "");
    const card = h(
      "div",
      {
        class: `node-card${selected ? " is-selected" : ""}${primary ? " is-primary" : ""}`,
        draggable: true,
        dataset: {
          nodeId,
          collapsed: collapsed ? "true" : "false"
        },
        tabindex: primary ? 0 : -1,
        role: "treeitem",
        "aria-label": label,
        "aria-selected": selected ? "true" : "false",
        "aria-expanded": hasChildren ? collapsed ? "false" : "true" : void 0,
        onmousedown: (event) => {
          const currentCard = event.currentTarget;
          if (event.detail >= 2 && !isInteractiveInsideCard(event.target, currentCard)) {
            event.preventDefault();
          }
        },
        onclick: (event) => {
          event.stopPropagation();
          const currentCard = event.currentTarget;
          if (event.detail >= 2 && !isInteractiveInsideCard(event.target, currentCard)) {
            if (currentCard.querySelector(".rename-input")) return;
            if (!store.selection.nodeIds.includes(nodeId) || store.selection.nodeIds.length !== 1) {
              store.select(nodeId);
            }
            ctx.rename.startNodeRename(nodeId);
            return;
          }
          store.select(nodeId, null, {
            additive: event.ctrlKey || event.metaKey,
            range: event.shiftKey
          });
        },
        oncontextmenu: (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!store.selection.nodeIds.includes(nodeId)) {
            store.select(nodeId);
          }
          ctx.hooks.onOpenNodeContextMenu(event, nodeId);
        }
      },
      [
        depth === 0 ? h("span", { class: "node-anchor" }) : null,
        h(
          "div",
          {
            class: `node-title${node.title ? "" : " is-empty"}`,
            title: "双击改名",
            ondblclick: (event) => {
              event.stopPropagation();
              if (card.querySelector(".rename-input")) return;
              ctx.rename.startNodeRename(nodeId);
            }
          },
          node.title || "未命名节点"
        ),
        node.time ? h(
          "div",
          { class: `node-time${depth === 0 && !inUnfiled ? " node-time-outside" : ""}` },
          node.time
        ) : null,
        node.body ? h("div", { class: "node-body" }, node.body) : null,
        node.media.length > 0 ? h(
          "div",
          { class: "node-thumbs" },
          node.media.map((ref) => renderMedia(ctx, ref, nodeId))
        ) : null,
        node.links.length > 0 ? h(
          "div",
          { class: "node-chips" },
          node.links.map((link2) => renderLinkChip(ctx, nodeId, link2))
        ) : null,
        quickAddButton("before", "在前面插入同级节点", () => {
          store.addSiblingBefore(nodeId);
        }),
        quickAddButton("after", "在后面新增同级节点", () => {
          store.addSibling(nodeId);
        }),
        h("span", { class: "node-edge" }, [
          hasChildren ? h(
            "button",
            {
              class: "node-toggle",
              type: "button",
              draggable: false,
              title: collapsed ? "展开" : "折叠",
              "aria-label": collapsed ? "展开子节点" : "折叠子节点",
              // 阻止抢走右侧面板输入框焦点
              onmousedown: (event) => {
                event.preventDefault();
              },
              onclick: (event) => {
                event.stopPropagation();
                store.toggleCollapse(nodeId);
              }
            },
            collapsed ? String(node.children.length) : "−"
          ) : null,
          quickAddButton("child", "新增子节点", () => {
            store.addChild(nodeId);
          })
        ])
      ]
    );
    return card;
  }
  function renderNodeItem(ctx, nodeId, depth, inheritedColor, inUnfiled = false) {
    const node = ctx.store.findNode(nodeId);
    if (!node) return null;
    const color = node.color || inheritedColor;
    const hasChildren = node.children.length > 0;
    const collapsed = ctx.store.isCollapsed(nodeId);
    const card = buildNodeCard(ctx, nodeId, depth, inUnfiled);
    if (!card) return null;
    const item = h(
      "li",
      {
        class: "node" + (depth === 0 ? " node-root" : "") + (hasChildren ? " has-children" : "") + (collapsed ? " is-collapsed" : ""),
        dataset: {
          nodeId,
          ownColor: node.color || ""
        },
        style: nodeColors(color, depth)
      },
      card
    );
    ctx.nodeElMap.set(nodeId, item);
    if (hasChildren && !collapsed) {
      const childrenList = h(
        "ol",
        { class: "node-children" },
        node.children.map((cid) => renderNodeItem(ctx, cid, depth + 1, color, inUnfiled))
      );
      item.appendChild(childrenList);
    }
    return item;
  }
  function syncAxisHasRootTimes(ctx, axisEl) {
    if (!axisEl) return;
    const containerId = axisEl.getAttribute("data-container-id") || axisEl.getAttribute("data-axis-id");
    if (!containerId) return;
    const ids = ctx.store.containerList(containerId);
    if (!ids) return;
    const hasRootTimes = ids.some((nid) => Boolean(ctx.store.findNode(nid)?.time));
    axisEl.classList.toggle("has-root-times", hasRootTimes);
  }
  function patchNodeCard(ctx, nodeId) {
    const item = ctx.nodeElMap.get(nodeId);
    if (!item || !item.isConnected) return false;
    const node = ctx.store.findNode(nodeId);
    if (!node) return false;
    if ((item.dataset.ownColor ?? "") !== (node.color || "")) {
      return false;
    }
    const oldCard = directCardOf2(item);
    if (!oldCard) return false;
    const depth = item.classList.contains("node-root") ? 0 : 1;
    const axisEl = item.closest(".axis");
    const inUnfiled = Boolean(axisEl?.classList.contains("axis-unfiled"));
    const hadFocus = document.activeElement === oldCard;
    const newCard = buildNodeCard(ctx, nodeId, depth, inUnfiled);
    if (!newCard) return false;
    item.replaceChild(newCard, oldCard);
    if (hadFocus) {
      newCard.focus({ preventScroll: true });
    }
    if (depth === 0) {
      syncAxisHasRootTimes(ctx, axisEl);
    }
    ctx.onScheduleConnectors();
    return true;
  }

  // src/ui/canvas/dnd.ts
  var EDGE_RATIO = 0.25;
  var SCROLL_ZONE = 60;
  var SCROLL_MAX = 22;
  function directCardOf3(li) {
    for (let i = 0; i < li.children.length; i++) {
      const child = li.children[i];
      if (child instanceof HTMLElement && child.classList.contains("node-card")) {
        return child;
      }
    }
    return li;
  }
  function escapeAttrValue2(value) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/["\\]/g, "\\$&");
  }
  function attachCanvasDnd(canvasEl, store, onScrolled, external) {
    let draggingId = null;
    let draggingIds = [];
    let marker = null;
    let draggingAxisId = null;
    let axisMarker = null;
    let scrollFrame = 0;
    let scrollDelta = { x: 0, y: 0 };
    function scroller() {
      let el = canvasEl;
      while (el && el !== document.body) {
        const style = window.getComputedStyle(el);
        const canY = /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight;
        const canX = /(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth;
        if (canY || canX) return el;
        el = el.parentElement;
      }
      return null;
    }
    function edgeDelta(event, host) {
      const rect = host.getBoundingClientRect();
      const delta = { x: 0, y: 0 };
      function amount(distance) {
        const ratio = 1 - Math.max(0, Math.min(distance, SCROLL_ZONE)) / SCROLL_ZONE;
        return Math.round(ratio * SCROLL_MAX);
      }
      if (event.clientY - rect.top < SCROLL_ZONE) delta.y = -amount(event.clientY - rect.top);
      else if (rect.bottom - event.clientY < SCROLL_ZONE) delta.y = amount(rect.bottom - event.clientY);
      if (event.clientX - rect.left < SCROLL_ZONE) delta.x = -amount(event.clientX - rect.left);
      else if (rect.right - event.clientX < SCROLL_ZONE) delta.x = amount(rect.right - event.clientX);
      if (event.altKey && delta.y && !delta.x) {
        delta.x = delta.y;
        delta.y = 0;
      }
      return delta;
    }
    function stopAutoScroll() {
      if (scrollFrame) {
        cancelAnimationFrame(scrollFrame);
        scrollFrame = 0;
      }
      scrollDelta = { x: 0, y: 0 };
    }
    function tick() {
      scrollFrame = 0;
      if (!draggingId && !draggingAxisId) return;
      const host = scroller();
      if (!host || !scrollDelta.x && !scrollDelta.y) return;
      host.scrollLeft += scrollDelta.x;
      host.scrollTop += scrollDelta.y;
      onScrolled?.();
      scrollFrame = requestAnimationFrame(tick);
    }
    function startAutoScroll() {
      if (scrollFrame) return;
      scrollFrame = requestAnimationFrame(tick);
    }
    function clearMarker() {
      if (!marker) return;
      marker.el.classList.remove("drop-before", "drop-after", "drop-inside", "drop-append-target");
      marker = null;
    }
    function clearAxisMarker() {
      if (!axisMarker) return;
      axisMarker.el.classList.remove("axis-drop-before", "axis-drop-after");
      axisMarker = null;
    }
    function clearAxisDragging() {
      if (draggingAxisId) {
        const axisEl = canvasEl.querySelector(
          `.axis[data-axis-id="${escapeAttrValue2(draggingAxisId)}"]`
        );
        if (axisEl) axisEl.classList.remove("axis-dragging");
      }
      draggingAxisId = null;
      clearAxisMarker();
      if (!draggingId) {
        canvasEl.classList.remove("drag-active");
        stopAutoScroll();
      }
    }
    function axisCandidateAt(event) {
      const target = event.target instanceof Element ? event.target : null;
      const axisEl = target?.closest(".axis[data-axis-id]:not(.axis-unfiled)");
      const axisId = axisEl?.dataset.axisId;
      if (!axisEl || !axisId || axisId === draggingAxisId) return null;
      const rect = axisEl.getBoundingClientRect();
      const isVerticalLayout = canvasEl.dataset.orientation === "vertical";
      const zone = isVerticalLayout ? event.clientX < rect.left + rect.width / 2 ? "before" : "after" : event.clientY < rect.top + rect.height / 2 ? "before" : "after";
      return { el: axisEl, axisId, zone };
    }
    function showAxisMarker(candidate) {
      if (axisMarker && axisMarker.el === candidate.el && axisMarker.zone === candidate.zone) return;
      clearAxisMarker();
      candidate.el.classList.add(candidate.zone === "before" ? "axis-drop-before" : "axis-drop-after");
      axisMarker = candidate;
    }
    function isHorizontalRootAxis() {
      const o = canvasEl.dataset.orientation;
      return o === "horizontal" || o === "fishbone";
    }
    function zoneOf(event, card) {
      const rect = card.getBoundingClientRect();
      const isRootCard = Boolean(card.parentElement?.classList.contains("node-root"));
      const ratio = isHorizontalRootAxis() && isRootCard ? (event.clientX - rect.left) / Math.max(rect.width, 1) : (event.clientY - rect.top) / Math.max(rect.height, 1);
      if (ratio < EDGE_RATIO) return "before";
      if (ratio > 1 - EDGE_RATIO) return "after";
      return "inside";
    }
    function canDropInto(containerId) {
      return store.canContain(containerId, draggingIds);
    }
    function resolve(card, zone) {
      const nodeId = card.dataset.nodeId;
      if (!nodeId) return null;
      const loc = store.locate(nodeId);
      if (!loc) return null;
      if (zone === "inside") {
        if (draggingIds.includes(nodeId)) return null;
        if (!canDropInto(nodeId)) return null;
        const targetNode = store.findNode(nodeId);
        if (!targetNode) return null;
        return {
          el: card,
          zone,
          containerId: nodeId,
          index: targetNode.children.length
        };
      }
      const containerId = loc.parentId || loc.axisId;
      if (!containerId || draggingIds.includes(containerId)) return null;
      if (!canDropInto(containerId)) return null;
      return {
        el: card,
        zone,
        containerId,
        index: zone === "before" ? loc.index : loc.index + 1
      };
    }
    function closestWithData(target, key) {
      let el = target instanceof Node ? target : null;
      while (el && el !== canvasEl) {
        if (el instanceof HTMLElement && el.dataset[key]) {
          return el;
        }
        el = el.parentNode;
      }
      return null;
    }
    function candidateAt(event) {
      const nodeEl = closestWithData(event.target, "nodeId");
      const targetNodeId = nodeEl?.dataset.nodeId;
      if (nodeEl && targetNodeId) {
        if (draggingIds.includes(targetNodeId)) return null;
        const card = nodeEl.classList.contains("node-card") ? nodeEl : directCardOf3(nodeEl);
        const zone = zoneOf(event, card);
        let candidate = resolve(card, zone);
        if (!candidate && zone === "inside") {
          candidate = resolve(card, "after") || resolve(card, "before");
        }
        return candidate;
      }
      const containerEl = closestWithData(event.target, "containerId") || closestWithData(event.target, "axisId");
      if (!containerEl) return null;
      const containerId = containerEl.dataset.containerId || containerEl.dataset.axisId;
      if (!containerId || !canDropInto(containerId)) return null;
      const list2 = store.containerList(containerId);
      if (!list2) return null;
      const bodyEl = containerEl.querySelector(".axis-body") || containerEl;
      return {
        el: bodyEl,
        zone: "append",
        containerId,
        index: list2.length
      };
    }
    function showMarker(candidate) {
      if (candidate.zone === "append") {
        clearMarker();
        candidate.el.classList.add("drop-append-target");
      } else {
        if (marker && marker.el === candidate.el && marker.zone === candidate.zone) return;
        clearMarker();
        candidate.el.classList.add(`drop-${candidate.zone}`);
      }
      marker = candidate;
    }
    function clearDragging() {
      for (const id of draggingIds) {
        const li = canvasEl.querySelector(
          `li.node[data-node-id="${escapeAttrValue2(id)}"]`
        );
        if (li) directCardOf3(li).classList.remove("dragging");
      }
      draggingId = null;
      draggingIds = [];
      canvasEl.classList.remove("drag-active");
      stopAutoScroll();
      clearMarker();
    }
    function onDragStart(event) {
      const target = event.target instanceof Element ? event.target : null;
      const axisHead = target?.closest(".axis-head");
      if (axisHead) {
        if (target?.closest(".rename-input, .axis-fav-btn, .axis-add") || axisHead.closest(".axis-unfiled")) {
          event.preventDefault();
          return;
        }
        const axisEl = axisHead.closest(".axis[data-axis-id]:not(.axis-unfiled)");
        const axisId = axisEl?.dataset.axisId;
        if (!axisEl || !axisId) return;
        draggingAxisId = axisId;
        axisEl.classList.add("axis-dragging");
        canvasEl.classList.add("drag-active");
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("application/x-tl-axis", axisId);
        }
        return;
      }
      if (target?.closest(".node-toggle, .thumb, .chip, .rename-input")) {
        event.preventDefault();
        return;
      }
      const li = closestWithData(event.target, "nodeId");
      const nodeId = li?.dataset.nodeId;
      if (!li || !nodeId) return;
      draggingId = nodeId;
      const selected = store.selectedIds();
      draggingIds = selected.includes(nodeId) ? selected : [nodeId];
      for (const id of draggingIds) {
        const item = canvasEl.querySelector(
          `li.node[data-node-id="${escapeAttrValue2(id)}"]`
        );
        if (item) directCardOf3(item).classList.add("dragging");
      }
      canvasEl.classList.add("drag-active");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", nodeId);
      }
    }
    function onDragEnd(event) {
      const ids = draggingIds.slice();
      const hadNodeDrag = Boolean(draggingId && ids.length > 0);
      clearAxisDragging();
      clearDragging();
      if (hadNodeDrag && external?.onExternalDrop && event.clientX !== 0 && event.clientY !== 0) {
        external.onExternalDrop(ids, event.clientX, event.clientY);
      }
      external?.onExternalDragEnd?.();
    }
    function onDragOver(event) {
      if (draggingAxisId) {
        const candidate2 = axisCandidateAt(event);
        if (!candidate2) {
          clearAxisMarker();
        } else {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
          showAxisMarker(candidate2);
        }
        const host2 = scroller();
        if (host2) {
          scrollDelta = edgeDelta(event, host2);
          if (scrollDelta.x || scrollDelta.y) startAutoScroll();
          else stopAutoScroll();
        }
        return;
      }
      if (!draggingId) return;
      const candidate = candidateAt(event);
      if (!candidate) {
        clearMarker();
      } else {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        showMarker(candidate);
      }
      const host = scroller();
      if (host) {
        scrollDelta = edgeDelta(event, host);
        if (scrollDelta.x || scrollDelta.y) startAutoScroll();
        else stopAutoScroll();
      }
    }
    function onDragLeave(event) {
      const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
      if (axisMarker && (!related || !axisMarker.el.contains(related))) {
        clearAxisMarker();
      }
      if (marker && (!related || !marker.el.contains(related))) {
        clearMarker();
      }
      if (!related || !canvasEl.contains(related)) {
        stopAutoScroll();
      }
    }
    function onDrop(event) {
      if (draggingAxisId) {
        event.preventDefault();
        const dragAxisId = draggingAxisId;
        const target2 = axisCandidateAt(event) ?? axisMarker;
        stopAutoScroll();
        clearAxisDragging();
        if (!target2 || target2.axisId === dragAxisId) return;
        const axes = store.activePage().axes;
        const fromIdx = axes.findIndex((a) => a.id === dragAxisId);
        const targetIdx = axes.findIndex((a) => a.id === target2.axisId);
        if (fromIdx < 0 || targetIdx < 0) return;
        const toIdx = target2.zone === "before" ? fromIdx < targetIdx ? targetIdx - 1 : targetIdx : fromIdx < targetIdx ? targetIdx : targetIdx + 1;
        store.moveAxis(dragAxisId, toIdx);
        return;
      }
      if (!draggingId) return;
      event.preventDefault();
      const ids = draggingIds.slice();
      const target = candidateAt(event);
      stopAutoScroll();
      clearDragging();
      if (!target) return;
      store.moveNodes(ids, target.containerId, target.index);
    }
    function onWindowDragOverExternal(event) {
      if (!draggingId || !external?.onExternalDragOver) return;
      if (canvasEl.contains(event.target)) {
        external.onExternalDragEnd?.();
        return;
      }
      if (external.onExternalDragOver(event.clientX, event.clientY)) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      }
    }
    function onWindowDropExternal(event) {
      if (!draggingId || !external?.onExternalDrop) return;
      if (canvasEl.contains(event.target)) return;
      const ids = draggingIds.slice();
      if (external.onExternalDrop(ids, event.clientX, event.clientY)) {
        event.preventDefault();
        stopAutoScroll();
        clearDragging();
        external.onExternalDragEnd?.();
      }
    }
    canvasEl.addEventListener("dragstart", onDragStart);
    canvasEl.addEventListener("dragend", onDragEnd);
    canvasEl.addEventListener("dragover", onDragOver);
    canvasEl.addEventListener("dragleave", onDragLeave);
    canvasEl.addEventListener("drop", onDrop);
    window.addEventListener("dragover", onWindowDragOverExternal);
    window.addEventListener("drop", onWindowDropExternal);
    return () => {
      stopAutoScroll();
      clearAxisDragging();
      clearDragging();
      canvasEl.removeEventListener("dragstart", onDragStart);
      canvasEl.removeEventListener("dragend", onDragEnd);
      canvasEl.removeEventListener("dragover", onDragOver);
      canvasEl.removeEventListener("dragleave", onDragLeave);
      canvasEl.removeEventListener("drop", onDrop);
      window.removeEventListener("dragover", onWindowDragOverExternal);
      window.removeEventListener("drop", onWindowDropExternal);
    };
  }

  // src/ui/canvas/canvas-view.ts
  function escapeAttrValue3(value) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/["\\]/g, "\\$&");
  }
  function createCanvasView(opts) {
    const { canvasEl, panelEl, store, assets, hooks, onZoomChange } = opts;
    const nodeElMap = /* @__PURE__ */ new Map();
    const rename = createInlineRename(canvasEl, store);
    const zoom = createZoomController(canvasEl, panelEl, (scale) => {
      onZoomChange?.(scale);
      connectors.schedule();
    });
    const connectors = createConnectors(
      canvasEl,
      store,
      () => zoom.get(),
      () => {
        if (store.viewState.view === "horizontal" || store.viewState.view === "fishbone") {
          relayoutActiveAxes();
          zoom.syncSizer();
        }
      }
    );
    const cardCtx = {
      store,
      assets,
      hooks,
      rename,
      nodeElMap,
      onScheduleConnectors: () => connectors.schedule()
    };
    const detachDnd = attachCanvasDnd(canvasEl, store, () => connectors.schedule(), opts.externalDnd);
    function renderAxis(axis, orientation) {
      const selected = store.selection.axisId === axis.id;
      const isFav = store.isFavoriteAxis(axis.id);
      const body = h(
        "ol",
        { class: "axis-body" },
        axis.nodes.map(
          (nid, index) => renderNodeItem(cardCtx, nid, 0, branchColor(index, store.viewState.theme), false)
        )
      );
      if (axis.nodes.length === 0) {
        body.appendChild(h("li", { class: "axis-empty" }, "还没有节点"));
      }
      const head = h(
        "div",
        {
          class: "axis-head",
          draggable: true,
          oncontextmenu: (event) => {
            event.preventDefault();
            event.stopPropagation();
            store.select(null, axis.id);
            hooks.onOpenAxisContextMenu(event, axis.id);
          }
        },
        [
          h(
            "span",
            {
              class: "axis-grip",
              "aria-hidden": "true",
              title: "拖动调整时间轴顺序"
            },
            "⋮⋮"
          ),
          h(
            "button",
            {
              class: `axis-title${selected ? " is-selected" : ""}`,
              type: "button",
              title: "选中这条时间轴；双击可改名",
              onclick: (event) => {
                event.stopPropagation();
                store.select(null, axis.id);
              },
              ondblclick: (event) => {
                event.stopPropagation();
                event.preventDefault();
                rename.startAxisRename(axis.id);
              }
            },
            axis.title || "未命名时间轴"
          ),
          h(
            "button",
            {
              class: `axis-fav-btn${isFav ? " is-fav" : ""}`,
              type: "button",
              title: isFav ? "取消收藏这条时间轴" : "收藏这条时间轴",
              "aria-label": isFav ? `取消收藏「${axis.title || "未命名时间轴"}」` : `收藏「${axis.title || "未命名时间轴"}」`,
              "aria-pressed": String(isFav),
              onclick: (event) => {
                event.stopPropagation();
                store.toggleFavoriteAxis(axis.id);
              }
            },
            isFav ? "★" : "☆"
          ),
          h("span", { class: "axis-count" }, `${axis.nodes.length} 个顶层节点`),
          h(
            "button",
            {
              class: "axis-add",
              type: "button",
              title: "在这条时间轴末尾新增节点",
              onclick: (event) => {
                event.stopPropagation();
                store.addNodeToAxis(axis.id);
              }
            },
            "＋ 节点"
          )
        ]
      );
      const hasRootTimes = axis.nodes.some((nid) => Boolean(store.findNode(nid)?.time));
      return h(
        "section",
        {
          class: `axis axis-${orientation}` + (selected ? " is-selected" : "") + (hasRootTimes ? " has-root-times" : ""),
          dataset: {
            axisId: axis.id,
            containerId: axis.id
          }
        },
        [head, body]
      );
    }
    function renderUnfiled(page, orientation) {
      const ids = page.unfiled;
      if (!ids || ids.length === 0) return null;
      const unfiledId = store.unfiledId(page.id);
      const body = h(
        "ol",
        { class: "axis-body unfiled-body" },
        ids.map(
          (nid, index) => renderNodeItem(cardCtx, nid, 0, branchColor(index, store.viewState.theme), true)
        )
      );
      const head = h("div", { class: "axis-head" }, [
        h("span", { class: "axis-title unfiled-title" }, "未归类"),
        h("span", { class: "axis-count" }, `${ids.length} 个节点`),
        h("span", { class: "unfiled-hint" }, "拖到某条时间轴上，或者右键删除")
      ]);
      return h(
        "section",
        {
          class: `axis axis-${orientation} axis-unfiled`,
          dataset: {
            axisId: unfiledId,
            containerId: unfiledId
          }
        },
        [head, body]
      );
    }
    const HEAD_TO_FIRST_GAP = 44;
    const MIN_AXIS_SEG_GAP = 56;
    const LEVEL1_TRUNK_GAP = 36;
    const SIDE_SUBTREE_CLEARANCE = 34;
    const ROOT_TO_CHILDREN_GAP = 34;
    const HORIZ_TOP_PAD = 24;
    const HORIZ_BOTTOM_PAD = 24;
    const HORIZ_RIGHT_PAD = 24;
    function layoutHorizontalAxis(axisEl) {
      const headEl = axisEl.querySelector(":scope > .axis-head");
      const bodyEl = axisEl.querySelector(":scope > .axis-body");
      if (!headEl || !bodyEl) return;
      const headW = headEl.offsetWidth;
      const headH = headEl.offsetHeight;
      const rootLis = Array.from(bodyEl.querySelectorAll(":scope > li.node-root"));
      if (rootLis.length === 0) {
        const emptyEl = bodyEl.querySelector(":scope > .axis-empty");
        const emptyW = emptyEl ? emptyEl.offsetWidth : 0;
        const emptyH = emptyEl ? emptyEl.offsetHeight : 0;
        const totalH2 = Math.ceil(Math.max(headH, emptyH) + 32);
        const totalW2 = Math.ceil(headW + (emptyEl ? HEAD_TO_FIRST_GAP + emptyW : 0) + HORIZ_RIGHT_PAD);
        axisEl.style.width = `${totalW2}px`;
        axisEl.style.height = `${totalH2}px`;
        bodyEl.style.width = `${totalW2}px`;
        bodyEl.style.height = `${totalH2}px`;
        headEl.style.left = "0px";
        headEl.style.top = `${Math.round((totalH2 - headH) / 2)}px`;
        axisEl.dataset.spineY = String(Math.round(totalH2 / 2));
        if (emptyEl) {
          emptyEl.style.position = "absolute";
          emptyEl.style.left = `${Math.round(headW + HEAD_TO_FIRST_GAP)}px`;
          emptyEl.style.top = `${Math.round((totalH2 - emptyH) / 2)}px`;
        }
        return;
      }
      const branches = [];
      let prevRootRight = headW;
      const sideBound = { up: headW, down: headW };
      for (let i = 0; i < rootLis.length; i++) {
        const rootLi = rootLis[i];
        const side = i % 2 === 0 ? "down" : "up";
        rootLi.dataset.branchSide = side;
        const card = directCardOf2(rootLi);
        if (!card) continue;
        const childrenEl = rootLi.querySelector(":scope > .node-children");
        const rootW = card.offsetWidth;
        const rootH = card.offsetHeight;
        const childrenW = childrenEl ? childrenEl.offsetWidth : 0;
        const childrenH = childrenEl ? childrenEl.offsetHeight : 0;
        const hasOutsideTime = Boolean(card.querySelector(":scope > .node-time-outside"));
        const fromPrev = i === 0 ? headW + HEAD_TO_FIRST_GAP : prevRootRight + MIN_AXIS_SEG_GAP;
        const fromSameSide = sideBound[side] > headW ? sideBound[side] + SIDE_SUBTREE_CLEARANCE : 0;
        const rootLeft = Math.max(fromPrev, fromSameSide);
        const rootCenterX = rootLeft + rootW / 2;
        const childrenLeft = rootCenterX + LEVEL1_TRUNK_GAP;
        const branchRight = Math.max(rootLeft + rootW, childrenH > 0 ? childrenLeft + childrenW : 0);
        prevRootRight = rootLeft + rootW;
        sideBound[side] = Math.max(sideBound[side], branchRight);
        branches.push({
          rootLi,
          card,
          childrenEl,
          side,
          rootW,
          rootH,
          childrenW,
          childrenH,
          hasOutsideTime,
          rootLeft,
          childrenLeft
        });
      }
      let maxUpExtent = headH / 2;
      let maxDownExtent = headH / 2;
      for (const b of branches) {
        const upExtent = b.side === "up" ? b.rootH / 2 + (b.childrenH > 0 ? ROOT_TO_CHILDREN_GAP + b.childrenH : 0) : b.rootH / 2 + (b.hasOutsideTime ? 26 : 0);
        const downExtent = b.side === "down" ? b.rootH / 2 + (b.childrenH > 0 ? ROOT_TO_CHILDREN_GAP + b.childrenH : 0) : b.rootH / 2 + (b.hasOutsideTime ? 26 : 0);
        if (upExtent > maxUpExtent) maxUpExtent = upExtent;
        if (downExtent > maxDownExtent) maxDownExtent = downExtent;
      }
      const spineY = Math.ceil(HORIZ_TOP_PAD + maxUpExtent);
      const totalH = Math.ceil(spineY + maxDownExtent + HORIZ_BOTTOM_PAD);
      const totalW = Math.ceil(
        Math.max(headW, prevRootRight, sideBound.up, sideBound.down) + HORIZ_RIGHT_PAD
      );
      axisEl.style.width = `${totalW}px`;
      axisEl.style.height = `${totalH}px`;
      bodyEl.style.width = `${totalW}px`;
      bodyEl.style.height = `${totalH}px`;
      headEl.style.left = "0px";
      headEl.style.top = `${Math.round(spineY - headH / 2)}px`;
      axisEl.dataset.spineY = String(spineY);
      for (const b of branches) {
        b.card.style.left = `${Math.round(b.rootLeft)}px`;
        b.card.style.top = `${Math.round(spineY - b.rootH / 2)}px`;
        if (b.childrenEl) {
          b.childrenEl.style.left = `${Math.round(b.childrenLeft)}px`;
          const childrenTop = b.side === "down" ? spineY + b.rootH / 2 + ROOT_TO_CHILDREN_GAP : spineY - b.rootH / 2 - ROOT_TO_CHILDREN_GAP - b.childrenH;
          b.childrenEl.style.top = `${Math.round(childrenTop)}px`;
        }
      }
    }
    const COT602 = 1 / Math.sqrt(3);
    const FISHBONE_SPINE_CLEARANCE = 38;
    const FISHBONE_RIB_BRANCH_LEN = 44;
    const FISHBONE_ROOT_TIP_LEAD = 32;
    const FISHBONE_ROOT_TIP_GAP = 8;
    const FISHBONE_MIN_RIB_DY = 68;
    const FISHBONE_CHILD_ROW_GAP = 16;
    const FISHBONE_HEAD_TO_FIRST_ATTACH = 42;
    const FISHBONE_MIN_ATTACH_STEP = 64;
    const FISHBONE_RIB_CLEARANCE = 44;
    const FISHBONE_TOP_PAD = 24;
    const FISHBONE_BOTTOM_PAD = 24;
    const FISHBONE_RIGHT_PAD = 36;
    function layoutFishboneAxis(axisEl) {
      const headEl = axisEl.querySelector(":scope > .axis-head");
      const bodyEl = axisEl.querySelector(":scope > .axis-body");
      if (!headEl || !bodyEl) return;
      const headW = headEl.offsetWidth;
      const headH = headEl.offsetHeight;
      const rootLis = Array.from(bodyEl.querySelectorAll(":scope > li.node-root"));
      if (rootLis.length === 0) {
        const emptyEl = bodyEl.querySelector(":scope > .axis-empty");
        const emptyW = emptyEl ? emptyEl.offsetWidth : 0;
        const emptyH = emptyEl ? emptyEl.offsetHeight : 0;
        const totalH2 = Math.ceil(Math.max(headH, emptyH) + 32);
        const totalW2 = Math.ceil(
          headW + (emptyEl ? 44 + emptyW : 0) + FISHBONE_RIGHT_PAD
        );
        axisEl.style.width = `${totalW2}px`;
        axisEl.style.height = `${totalH2}px`;
        bodyEl.style.width = `${totalW2}px`;
        bodyEl.style.height = `${totalH2}px`;
        headEl.style.left = "0px";
        headEl.style.top = "16px";
        axisEl.dataset.spineY = String(Math.round(16 + headH / 2));
        axisEl.dataset.backboneEndX = String(Math.round(headW + 44 + emptyW));
        if (emptyEl) {
          emptyEl.style.position = "absolute";
          emptyEl.style.left = `${Math.round(headW + 44)}px`;
          emptyEl.style.top = "16px";
        }
        return;
      }
      const branches = [];
      let prevAttachX = headW;
      const sideEnvelope = { up: headW, down: headW };
      let maxUpExtent = headH / 2;
      let maxDownExtent = headH / 2;
      let maxRight = headW + 80;
      for (let i = 0; i < rootLis.length; i++) {
        const rootLi = rootLis[i];
        const side = i % 2 === 0 ? "up" : "down";
        rootLi.dataset.branchSide = side;
        const card = directCardOf2(rootLi);
        if (!card) continue;
        const rootW = card.offsetWidth;
        const rootH = card.offsetHeight;
        const hasOutsideTime = Boolean(card.querySelector(":scope > .node-time-outside"));
        const childrenEl = rootLi.querySelector(":scope > .node-children");
        const childLis = childrenEl ? Array.from(childrenEl.children).filter(
          (el) => el instanceof HTMLLIElement && el.classList.contains("node")
        ) : [];
        const measuredRows = childLis.map((childLi) => {
          const rowW = childLi.offsetWidth;
          const rowH = childLi.offsetHeight;
          const cCard = directCardOf2(childLi);
          const cardCyOffset = cCard ? cCard.offsetTop + cCard.offsetHeight / 2 : rowH / 2;
          return { childLi, rowW, rowH, cardCyOffset };
        });
        const stackH = measuredRows.reduce((sum, r) => sum + r.rowH, 0) + Math.max(0, measuredRows.length - 1) * FISHBONE_CHILD_ROW_GAP;
        const childRows = [];
        let localTipX = 0;
        let localTipY = 0;
        let localRootLeft = 0;
        let localRootTop = 0;
        let localRootBottom = 0;
        let localRootRight = 0;
        let upExtent = 0;
        let downExtent = 0;
        if (side === "up") {
          let curTop = -(FISHBONE_SPINE_CLEARANCE + stackH);
          for (const r of measuredRows) {
            const rowTop = curTop;
            const localCy = rowTop + r.cardCyOffset;
            const dy = Math.max(0, -localCy);
            const localChildLeft = dy * COT602 + FISHBONE_RIB_BRANCH_LEN;
            childRows.push({
              childLi: r.childLi,
              rowW: r.rowW,
              rowH: r.rowH,
              rowTop,
              localChildLeft
            });
            curTop += r.rowH + FISHBONE_CHILD_ROW_GAP;
          }
          const ribTipDy = childRows.length > 0 ? FISHBONE_SPINE_CLEARANCE + stackH + FISHBONE_ROOT_TIP_LEAD : FISHBONE_MIN_RIB_DY;
          localTipX = ribTipDy * COT602;
          localTipY = -ribTipDy;
          localRootTop = localTipY - FISHBONE_ROOT_TIP_GAP - rootH;
          localRootBottom = localTipY - FISHBONE_ROOT_TIP_GAP;
          const rootCenterX = (ribTipDy + FISHBONE_ROOT_TIP_GAP + rootH / 2) * COT602;
          localRootLeft = rootCenterX - rootW / 2;
          localRootRight = localRootLeft + rootW;
          upExtent = Math.abs(localRootTop) + (hasOutsideTime ? 26 : 0);
        } else {
          let curTop = FISHBONE_SPINE_CLEARANCE;
          for (const r of measuredRows) {
            const rowTop = curTop;
            const localCy = rowTop + r.cardCyOffset;
            const dy = Math.max(0, localCy);
            const localChildLeft = dy * COT602 + FISHBONE_RIB_BRANCH_LEN;
            childRows.push({
              childLi: r.childLi,
              rowW: r.rowW,
              rowH: r.rowH,
              rowTop,
              localChildLeft
            });
            curTop += r.rowH + FISHBONE_CHILD_ROW_GAP;
          }
          const ribTipDy = childRows.length > 0 ? FISHBONE_SPINE_CLEARANCE + stackH + FISHBONE_ROOT_TIP_LEAD : FISHBONE_MIN_RIB_DY;
          localTipX = ribTipDy * COT602;
          localTipY = ribTipDy;
          localRootTop = localTipY + FISHBONE_ROOT_TIP_GAP;
          localRootBottom = localTipY + FISHBONE_ROOT_TIP_GAP + rootH;
          const rootCenterX = (ribTipDy + FISHBONE_ROOT_TIP_GAP + rootH / 2) * COT602;
          localRootLeft = rootCenterX - rootW / 2;
          localRootRight = localRootLeft + rootW;
          downExtent = localRootBottom + (hasOutsideTime ? 26 : 0);
        }
        let localMaxProj = 0;
        let localMinProj = 0;
        const includeBox = (left, right, top, bottom) => {
          const minDistToSpine = side === "up" ? Math.max(0, -bottom) : Math.max(0, top);
          const maxDistToSpine = side === "up" ? Math.max(0, -top) : Math.max(0, bottom);
          const projMax = right - minDistToSpine * COT602;
          const projMin = left - maxDistToSpine * COT602;
          if (projMax > localMaxProj) localMaxProj = projMax;
          if (projMin < localMinProj) localMinProj = projMin;
        };
        includeBox(localRootLeft, localRootRight, localRootTop, localRootBottom);
        for (const r of childRows) {
          includeBox(r.localChildLeft, r.localChildLeft + r.rowW, r.rowTop, r.rowTop + r.rowH);
        }
        const fromPrev = i === 0 ? headW + FISHBONE_HEAD_TO_FIRST_ATTACH : prevAttachX + FISHBONE_MIN_ATTACH_STEP;
        const fromSameSide = sideEnvelope[side] > headW ? sideEnvelope[side] - Math.min(0, localMinProj) + FISHBONE_RIB_CLEARANCE : 0;
        const attachX = Math.max(fromPrev, fromSameSide);
        prevAttachX = attachX;
        sideEnvelope[side] = Math.max(sideEnvelope[side], attachX + localMaxProj);
        let branchMaxRight = attachX + localRootRight;
        for (const r of childRows) {
          const rr = attachX + r.localChildLeft + r.rowW;
          if (rr > branchMaxRight) branchMaxRight = rr;
        }
        if (branchMaxRight > maxRight) maxRight = branchMaxRight;
        if (upExtent > maxUpExtent) maxUpExtent = upExtent;
        if (downExtent > maxDownExtent) maxDownExtent = downExtent;
        branches.push({
          rootLi,
          card,
          childrenEl,
          childRows,
          side,
          attachX,
          localTipX,
          localTipY,
          localRootLeft,
          localRootTop,
          maxRight: branchMaxRight,
          upExtent,
          downExtent
        });
      }
      const spineY = Math.ceil(FISHBONE_TOP_PAD + maxUpExtent);
      const totalH = Math.ceil(spineY + maxDownExtent + FISHBONE_BOTTOM_PAD);
      const backboneEndX = Math.round(Math.max(prevAttachX + 80, maxRight));
      const totalW = Math.ceil(Math.max(maxRight, backboneEndX) + FISHBONE_RIGHT_PAD);
      axisEl.style.width = `${totalW}px`;
      axisEl.style.height = `${totalH}px`;
      bodyEl.style.width = `${totalW}px`;
      bodyEl.style.height = `${totalH}px`;
      headEl.style.left = "0px";
      headEl.style.top = `${Math.round(spineY - headH / 2)}px`;
      axisEl.dataset.spineY = String(spineY);
      axisEl.dataset.backboneEndX = String(backboneEndX);
      for (const b of branches) {
        b.rootLi.dataset.ribAttachX = String(Math.round(b.attachX * 10) / 10);
        b.rootLi.dataset.ribTipX = String(Math.round((b.attachX + b.localTipX) * 10) / 10);
        b.rootLi.dataset.ribTipY = String(Math.round((spineY + b.localTipY) * 10) / 10);
        b.card.style.left = `${Math.round(b.attachX + b.localRootLeft)}px`;
        b.card.style.top = `${Math.round(spineY + b.localRootTop)}px`;
        if (b.childrenEl) {
          b.childrenEl.style.left = "0px";
          b.childrenEl.style.top = "0px";
          for (const r of b.childRows) {
            r.childLi.style.left = `${Math.round(b.attachX + r.localChildLeft)}px`;
            r.childLi.style.top = `${Math.round(spineY + r.rowTop)}px`;
          }
        }
      }
    }
    function relayoutActiveAxes() {
      const view = store.viewState.view;
      if (view === "horizontal") {
        const axes = canvasEl.querySelectorAll(".axis-horizontal:not(.axis-unfiled)");
        for (let i = 0; i < axes.length; i++) {
          layoutHorizontalAxis(axes[i]);
        }
      } else if (view === "fishbone") {
        const axes = canvasEl.querySelectorAll(".axis-fishbone:not(.axis-unfiled)");
        for (let i = 0; i < axes.length; i++) {
          layoutFishboneAxis(axes[i]);
        }
      }
    }
    function renderFull() {
      rename.commitActive();
      const page = store.activePage();
      const orientation = store.viewState.view;
      canvasEl.dataset.orientation = orientation;
      nodeElMap.clear();
      const wrap2 = h("div", {
        class: `axes axes-${orientation}`,
        dataset: { orientation }
      });
      for (const axis of page.axes) {
        wrap2.appendChild(renderAxis(axis, orientation));
      }
      wrap2.appendChild(
        h(
          "button",
          {
            class: orientation === "horizontal" || orientation === "fishbone" ? "add-axis add-axis-inline" : "add-axis",
            type: "button",
            title: "在当前页面增加一条同级时间轴",
            onclick: (event) => {
              event.stopPropagation();
              store.addAxis(page.id);
            }
          },
          "＋ 时间轴"
        )
      );
      const { stage } = zoom.ensureLayers();
      stage.replaceChildren(wrap2);
      if (orientation === "horizontal" || orientation === "fishbone") {
        relayoutActiveAxes();
      }
      zoom.syncSizer();
      connectors.refresh();
    }
    function patchNode(nodeId) {
      const ok = patchNodeCard(cardCtx, nodeId);
      if (ok && (store.viewState.view === "horizontal" || store.viewState.view === "fishbone")) {
        relayoutActiveAxes();
        zoom.syncSizer();
        connectors.schedule();
      }
      return ok;
    }
    function syncSelectionClasses() {
      const sel = store.selection;
      const selectedSet = new Set(sel.nodeIds);
      const oldCards = canvasEl.querySelectorAll(
        '.node-card.is-selected, .node-card.is-primary, .node-card[tabindex="0"]'
      );
      for (let i = 0; i < oldCards.length; i++) {
        const card = oldCards[i];
        const cid = card.dataset.nodeId;
        if (!cid || !selectedSet.has(cid)) {
          card.classList.remove("is-selected");
          card.setAttribute("aria-selected", "false");
        }
        if (cid !== sel.nodeId) {
          card.classList.remove("is-primary");
          card.tabIndex = -1;
        }
      }
      for (const id of sel.nodeIds) {
        const li = nodeElMap.get(id);
        const card = directCardOf2(li);
        if (!card) continue;
        card.classList.add("is-selected");
        card.setAttribute("aria-selected", "true");
        const isPrimary = id === sel.nodeId;
        card.classList.toggle("is-primary", isPrimary);
        card.tabIndex = isPrimary ? 0 : -1;
      }
      const axes = canvasEl.querySelectorAll(".axis");
      for (let i = 0; i < axes.length; i++) {
        const axisEl = axes[i];
        const isAxisSelected = Boolean(sel.axisId && axisEl.dataset.axisId === sel.axisId);
        axisEl.classList.toggle("is-selected", isAxisSelected);
        const titleEl = axisEl.querySelector(":scope > .axis-head > .axis-title");
        if (titleEl && !titleEl.classList.contains("unfiled-title")) {
          titleEl.classList.toggle("is-selected", isAxisSelected);
        }
      }
    }
    function scrollToNode(nodeId) {
      const li = nodeElMap.get(nodeId);
      const card = directCardOf2(li);
      if (!card || !card.isConnected) return;
      card.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function centerNode(nodeId) {
      const li = nodeElMap.get(nodeId);
      const card = directCardOf2(li);
      if (!card || !card.isConnected) return false;
      zoom.syncSizer();
      const cardRect = card.getBoundingClientRect();
      const canvasRect = canvasEl.getBoundingClientRect();
      const dx = cardRect.left + cardRect.width / 2 - (canvasRect.left + canvasEl.clientWidth / 2);
      const dy = cardRect.top + cardRect.height / 2 - (canvasRect.top + canvasEl.clientHeight / 2);
      canvasEl.scrollLeft = Math.max(0, canvasEl.scrollLeft + Math.round(dx));
      canvasEl.scrollTop = Math.max(0, canvasEl.scrollTop + Math.round(dy));
      return true;
    }
    function focusSelectedCard() {
      const primaryId = store.selection.nodeId;
      if (!primaryId) return;
      const li = nodeElMap.get(primaryId);
      const card = directCardOf2(li);
      if (!card || !card.isConnected) return;
      card.focus({ preventScroll: true });
    }
    function scrollToAxis(axisId) {
      const axisEl = canvasEl.querySelector(
        `.axis[data-axis-id="${escapeAttrValue3(axisId)}"]`
      );
      if (!axisEl) return;
      axisEl.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function centerAxis(axisId) {
      const axisEl = canvasEl.querySelector(
        `.axis[data-axis-id="${escapeAttrValue3(axisId)}"]`
      );
      if (!axisEl || !axisEl.isConnected) return false;
      zoom.syncSizer();
      const axisRect = axisEl.getBoundingClientRect();
      const canvasRect = canvasEl.getBoundingClientRect();
      if (store.viewState.view === "vertical") {
        const dx = axisRect.left + axisRect.width / 2 - (canvasRect.left + canvasEl.clientWidth / 2);
        canvasEl.scrollLeft = Math.max(0, canvasEl.scrollLeft + Math.round(dx));
      } else {
        const dy = axisRect.top + axisRect.height / 2 - (canvasRect.top + canvasEl.clientHeight / 2);
        canvasEl.scrollTop = Math.max(0, canvasEl.scrollTop + Math.round(dy));
      }
      return true;
    }
    function getNodeElement(nodeId) {
      const el = nodeElMap.get(nodeId);
      return el && el.isConnected ? el : null;
    }
    function onBlankClick(event) {
      if (event.target instanceof Element) {
        if (event.target.closest(".node-card, .axis-head, button, a, input, textarea, select")) {
          return;
        }
      }
      store.select(null);
    }
    function onBlankContextMenu(event) {
      if (event.target instanceof Element) {
        if (event.target.closest(".node-card, .axis-head")) {
          return;
        }
      }
      event.preventDefault();
      hooks.onOpenCanvasContextMenu(event);
    }
    canvasEl.addEventListener("click", onBlankClick);
    canvasEl.addEventListener("contextmenu", onBlankContextMenu);
    function destroy() {
      rename.cancelActive();
      detachDnd();
      connectors.destroy();
      zoom.destroy();
      canvasEl.removeEventListener("click", onBlankClick);
      canvasEl.removeEventListener("contextmenu", onBlankContextMenu);
      nodeElMap.clear();
    }
    return {
      renderFull,
      patchNode,
      syncSelectionClasses,
      scrollToNode,
      centerNode,
      focusSelectedCard,
      scrollToAxis,
      centerAxis,
      getNodeElement,
      zoom,
      connectors,
      rename,
      destroy
    };
  }

  // src/ui/panel/focus-keeper.ts
  var FIELD_LABELS = {
    title: "标题",
    time: "时刻",
    body: "正文",
    "axis-title": "时间轴名称",
    "project-title": "项目名",
    "page-title": "页面名称"
  };
  function escapeAttrValue4(value) {
    return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }
  function fieldLabelOf(field2) {
    const known = FIELD_LABELS[field2];
    if (known) return known;
    if (/^media:(\d+)$/.test(field2)) return "媒体说明";
    const linkMatch = /^link:(\d+):(.+)$/.exec(field2);
    if (linkMatch) {
      return linkMatch[2] === "label" ? "链接文字" : "链接目标";
    }
    return "内容";
  }
  function createFocusKeeper(panelEl, canvasEl, store) {
    let typingHint = null;
    let focusOutTimer = null;
    let destroyed = false;
    function cancelPendingFocusOut() {
      if (focusOutTimer !== null) {
        clearTimeout(focusOutTimer);
        focusOutTimer = null;
      }
    }
    function clearTypingHint() {
      if (typingHint && typingHint.parentNode) {
        typingHint.parentNode.removeChild(typingHint);
      }
      typingHint = null;
      const marked2 = canvasEl.querySelectorAll(".is-typing");
      for (const el of marked2) {
        el.classList.remove("is-typing");
      }
    }
    function capture() {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !panelEl.contains(active)) {
        return null;
      }
      const field2 = active.dataset.field;
      if (!field2) return null;
      const snapshot = {
        field: field2,
        start: null,
        end: null,
        scrollTop: null
      };
      try {
        if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
          if (typeof active.selectionStart === "number") {
            snapshot.start = active.selectionStart;
            snapshot.end = active.selectionEnd;
          }
        }
        if (active instanceof HTMLTextAreaElement) {
          snapshot.scrollTop = active.scrollTop;
        }
      } catch {
      }
      return snapshot;
    }
    function restore(snapshot) {
      if (!snapshot) return;
      const selector = `[data-field="${escapeAttrValue4(snapshot.field)}"]`;
      const target = panelEl.querySelector(selector);
      if (!(target instanceof HTMLElement)) return;
      target.focus({ preventScroll: true });
      try {
        if (snapshot.start !== null && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && typeof target.setSelectionRange === "function") {
          target.setSelectionRange(snapshot.start, snapshot.end ?? snapshot.start);
        }
        if (snapshot.scrollTop !== null && target instanceof HTMLTextAreaElement) {
          target.scrollTop = snapshot.scrollTop;
        }
      } catch {
      }
    }
    function syncTypingHint() {
      clearTypingHint();
      if (destroyed) return;
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !panelEl.contains(active)) {
        return;
      }
      const field2 = active.dataset.field;
      if (!field2) return;
      const nodeId = store.selection.nodeId;
      if (!nodeId) return;
      const node = store.findNode(nodeId);
      if (!node) return;
      if (canvasEl.querySelector(`li.node[data-node-id="${escapeAttrValue4(nodeId)}"]`)) {
        return;
      }
      let cur = store.locate(nodeId)?.parentId ?? null;
      let anchor = null;
      const visited = /* @__PURE__ */ new Set();
      while (cur && !visited.has(cur)) {
        visited.add(cur);
        const found = canvasEl.querySelector(`li.node[data-node-id="${escapeAttrValue4(cur)}"]`);
        if (found) {
          anchor = found;
          break;
        }
        cur = store.locate(cur)?.parentId ?? null;
      }
      if (!anchor) return;
      const anchorCard = anchor.querySelector(":scope > .node-card") ?? anchor.querySelector(".node-card");
      if (!anchorCard) return;
      const toggle = anchorCard.querySelector(":scope > .node-edge > .node-toggle") ?? anchorCard.querySelector(".node-edge > .node-toggle");
      if (!toggle || !toggle.parentNode) return;
      anchorCard.classList.add("is-typing");
      const name = node.title || "未命名节点";
      const label = fieldLabelOf(field2);
      const hintText = `正在输入：${name} · ${label}`;
      typingHint = h("span", { class: "typing-hint", title: hintText }, hintText);
      toggle.parentNode.appendChild(typingHint);
    }
    function onFocusIn() {
      cancelPendingFocusOut();
      syncTypingHint();
    }
    function onFocusOut() {
      cancelPendingFocusOut();
      focusOutTimer = setTimeout(() => {
        focusOutTimer = null;
        if (!destroyed) syncTypingHint();
      }, 0);
    }
    panelEl.addEventListener("focusin", onFocusIn);
    panelEl.addEventListener("focusout", onFocusOut);
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelPendingFocusOut();
      panelEl.removeEventListener("focusin", onFocusIn);
      panelEl.removeEventListener("focusout", onFocusOut);
      clearTypingHint();
    }
    return {
      capture,
      restore,
      syncTypingHint,
      clearTypingHint,
      destroy
    };
  }

  // src/ui/panel/panel.ts
  var isImeComposing2 = (ev) => ev.isComposing || ev.keyCode === 229;
  var KIND_LABEL2 = {
    image: "图片",
    video: "视频",
    audio: "音频",
    other: "素材"
  };
  var KIND_ICON2 = {
    image: "▢",
    video: "▶",
    audio: "♪",
    other: "?"
  };
  var LINK_TYPE_OPTIONS = [
    { value: "web", label: "网页" },
    { value: "node", label: "节点" },
    { value: "axis", label: "时间轴" },
    { value: "file", label: "本地文件" }
  ];
  function isLinkType(value) {
    return value === "web" || value === "node" || value === "axis" || value === "file";
  }
  function field(label, control, hint) {
    return h("label", { class: "field" }, [
      h("span", { class: "field-label" }, label),
      control,
      hint ? h("span", { class: "field-hint" }, hint) : null
    ]);
  }
  function textInput(value, placeholder, onInput, dataField, onKeyDown) {
    return h("input", {
      class: "input",
      type: "text",
      value,
      placeholder,
      dataset: dataField ? { field: dataField } : null,
      oninput: (ev) => {
        onInput(ev.target.value);
      },
      onkeydown: onKeyDown ?? null
    });
  }
  function textArea(value, placeholder, onInput, dataField) {
    return h(
      "textarea",
      {
        class: "input textarea",
        rows: 5,
        placeholder,
        dataset: dataField ? { field: dataField } : null,
        oninput: (ev) => {
          onInput(ev.target.value);
        }
      },
      value
    );
  }
  function selectControl(options2, value, onChange, dataField) {
    return h(
      "select",
      {
        class: "input",
        dataset: dataField ? { field: dataField } : null,
        onchange: (ev) => {
          onChange(ev.target.value);
        }
      },
      options2.map(
        (opt) => h("option", { value: opt.value, selected: opt.value === value }, opt.label)
      )
    );
  }
  function autoColorOf(store, nodeId) {
    const theme = store.viewState.theme;
    const loc = store.locate(nodeId);
    if (!loc) return branchColor(0, theme);
    const found = store.findAxis(loc.axisId);
    if (!found) return branchColor(0, theme);
    let top = nodeId;
    const visited = /* @__PURE__ */ new Set();
    while (!visited.has(top)) {
      visited.add(top);
      const current2 = store.locate(top);
      if (!current2 || !current2.parentId) break;
      top = current2.parentId;
    }
    const index = found.axis.nodes.indexOf(top);
    return branchColor(index >= 0 ? index : 0, theme);
  }
  function swatchRow(current2, autoColor, themeId, onPick) {
    const choices = colorChoicesForTheme(themeId);
    const labels = colorLabelsForTheme(themeId);
    return h(
      "div",
      { class: "swatches" },
      choices.map((value, i) => {
        const shown = value || autoColor;
        const colorLabel = labels[i] ?? shown;
        return h("button", {
          class: "swatch" + (current2 === value ? " is-active" : "") + (value ? "" : " swatch-auto"),
          type: "button",
          title: colorLabel,
          "aria-label": `标记色：${colorLabel}`,
          style: { "--swatch": shown },
          onclick: () => onPick(value)
        });
      })
    );
  }
  function targetOptions(store, type, selfId) {
    const options2 = [{ value: "", label: "请选择…" }];
    if (type === "node") {
      for (const page of store.project.pages) {
        const pageLabel = page.title || "未命名页面";
        for (const id of store.pageOrder(page.id)) {
          if (id === selfId) continue;
          if (!store.findNode(id)) continue;
          const pathText = nodePath(store.content, id);
          options2.push({ value: id, label: `${pageLabel} / ${pathText}` });
        }
      }
    } else if (type === "axis") {
      for (const page of store.project.pages) {
        const pageLabel = page.title || "未命名页面";
        for (const axis of page.axes) {
          const axisLabel = axis.title || "未命名时间轴";
          options2.push({ value: axis.id, label: `${pageLabel} / ${axisLabel}` });
        }
      }
    }
    return options2;
  }
  function createPropertyPanel(opts) {
    const { panelEl, store, assets, hooks, onFieldEdited } = opts;
    let draftLink = null;
    function notifyEdited() {
      onFieldEdited?.();
    }
    function focusDraftTarget(index) {
      const el = panelEl.querySelector(`[data-field="link:${index}:target"]`);
      if (el instanceof HTMLElement) {
        el.focus({ preventScroll: true });
      }
    }
    function mediaRow(node, index) {
      const ref = node.media[index];
      if (!ref) return null;
      const asset = store.project.assets[ref.asset];
      const assetName = asset?.name ?? ref.asset;
      const url = assets.urlOf(ref.asset);
      const linked = assets.has(ref.asset);
      const kind = asset ? mediaKind(asset.mime) : "other";
      const playable = Boolean(url && (kind === "video" || kind === "audio"));
      let preview;
      if (url && kind === "image") {
        preview = h(
          "button",
          {
            class: "panel-thumb-btn",
            type: "button",
            title: "放大查看",
            onclick: () => hooks.onOpenMediaPreview(ref.asset, node.id)
          },
          h("img", { class: "panel-thumb", src: url, alt: ref.caption || assetName })
        );
      } else {
        preview = h(
          "div",
          { class: `panel-thumb panel-thumb-missing is-${kind}` },
          linked ? [
            h("span", { class: "panel-thumb-icon" }, KIND_ICON2[kind]),
            h("span", null, KIND_LABEL2[kind])
          ] : "未关联"
        );
      }
      const modeBadge = asset ? h(
        "span",
        { class: `badge ${asset.mode === "embed" ? "badge-embed" : "badge-path"}` },
        asset.mode === "embed" ? "嵌入" : "仅路径"
      ) : h("span", { class: "badge badge-path" }, "缺失");
      return h("li", { class: "panel-image" }, [
        preview,
        h("div", { class: "panel-image-main" }, [
          h("div", { class: "panel-image-name" }, [assetName, modeBadge]),
          textInput(
            ref.caption,
            "说明（可留空）",
            (value) => {
              store.setMediaCaption(node.id, index, value, "panel");
              notifyEdited();
            },
            `media:${index}`
          ),
          h("div", { class: "panel-image-actions" }, [
            url && kind === "image" ? h(
              "a",
              {
                class: "btn btn-small",
                href: url,
                target: "_blank",
                rel: "noopener",
                title: "在新标签页打开这张图片"
              },
              "新标签页打开"
            ) : null,
            playable ? h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => hooks.onOpenMediaPreview(ref.asset, node.id)
              },
              kind === "video" ? "播放视频" : "播放音频"
            ) : null,
            linked ? null : h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => hooks.onRequestRelinkAssets(ref.asset)
              },
              "重新关联"
            )
          ])
        ]),
        h(
          "button",
          {
            class: "icon-btn",
            type: "button",
            title: "移除这个媒体",
            "aria-label": "移除这个媒体",
            onclick: () => {
              store.removeMedia(node.id, index);
            }
          },
          "×"
        )
      ]);
    }
    function createLinkTargetControl(type, nodeId, target, index, onChange, onKeyDown) {
      const fieldName = `link:${index}:target`;
      if (type === "web") {
        return textInput(target, "https://…", onChange, fieldName, onKeyDown);
      }
      if (type === "file") {
        return textInput(target, "例如 D:\\文档\\a.pdf", onChange, fieldName, onKeyDown);
      }
      return selectControl(targetOptions(store, type, nodeId), target, onChange, fieldName);
    }
    function linkRow(nodeId, index) {
      let draftType = null;
      const row = h("li", { class: "panel-link" });
      let typeControl = null;
      let targetControl = null;
      let labelControl = null;
      let openButton = null;
      function stored() {
        return store.findNode(nodeId)?.links[index];
      }
      function commit() {
        if (!typeControl || !targetControl || !labelControl || !openButton) return;
        const rawType = typeControl.value;
        const type = isLinkType(rawType) ? rawType : "web";
        const target = targetControl.value.trim();
        const label = labelControl.value;
        const next = { type, target, label };
        const complete = Boolean(target);
        if (complete) {
          store.setLink(nodeId, index, next, "panel");
          const freshLink = stored();
          if (freshLink && freshLink.type === next.type) {
            draftType = null;
          }
          notifyEdited();
        }
        row.classList.toggle("is-incomplete", !complete);
        openButton.disabled = !complete;
      }
      function build() {
        const link2 = stored();
        if (!link2) return;
        const fresh = Boolean(draftType && draftType !== link2.type);
        const activeType = fresh && draftType ? draftType : link2.type;
        const activeTarget = fresh ? "" : link2.target;
        const nextTypeControl = selectControl(
          LINK_TYPE_OPTIONS,
          activeType,
          (value) => {
            const base = stored();
            if (!base || !isLinkType(value)) return;
            draftType = value === base.type ? null : value;
            clear(row);
            build();
            typeControl?.focus();
          }
        );
        const nextTargetControl = createLinkTargetControl(
          activeType,
          nodeId,
          activeTarget,
          index,
          () => commit()
        );
        const nextLabelControl = textInput(
          link2.label,
          "显示文字（可留空）",
          () => commit(),
          `link:${index}:label`
        );
        const nextOpenButton = h(
          "button",
          {
            class: "btn btn-small",
            type: "button",
            disabled: fresh,
            onclick: () => {
              const current2 = stored();
              if (current2) hooks.onFollowLink(current2, nodeId);
            }
          },
          "打开"
        );
        typeControl = nextTypeControl;
        targetControl = nextTargetControl;
        labelControl = nextLabelControl;
        openButton = nextOpenButton;
        row.classList.toggle("is-incomplete", fresh);
        row.appendChild(
          h("div", { class: "panel-link-head" }, [
            nextTypeControl,
            h(
              "button",
              {
                class: "icon-btn",
                type: "button",
                title: "移除这个链接",
                "aria-label": "移除这个链接",
                onclick: () => {
                  store.removeLink(nodeId, index);
                }
              },
              "×"
            )
          ])
        );
        row.appendChild(nextTargetControl);
        row.appendChild(nextLabelControl);
        row.appendChild(nextOpenButton);
        row.appendChild(
          h(
            "span",
            { class: "panel-link-hint" },
            "请先填写链接目标，填好后才会替换原来的链接"
          )
        );
      }
      build();
      return row;
    }
    function draftLinkRow(draft, index) {
      const row = h("li", { class: "panel-link is-incomplete" });
      let openButton = null;
      let saveButton = null;
      function syncComplete() {
        const complete = Boolean(draft.target.trim());
        row.classList.toggle("is-incomplete", !complete);
        if (openButton) openButton.disabled = !complete;
        if (saveButton) saveButton.disabled = !complete;
      }
      function submitDraft() {
        const target = draft.target.trim();
        if (!target) return;
        const candidate = {
          type: draft.type,
          target,
          label: draft.label
        };
        const prevDraft = draftLink;
        draftLink = null;
        if (!store.addLink(draft.nodeId, candidate)) {
          draftLink = prevDraft;
          render();
        }
      }
      function onEnter(ev) {
        if (isImeComposing2(ev)) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          submitDraft();
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          draftLink = null;
          render();
        }
      }
      const typeControl = selectControl(LINK_TYPE_OPTIONS, draft.type, (value) => {
        if (!isLinkType(value)) return;
        draft.type = value;
        draft.target = "";
        render();
        focusDraftTarget(index);
      });
      const targetControl = createLinkTargetControl(
        draft.type,
        draft.nodeId,
        draft.target,
        index,
        (value) => {
          draft.target = value;
          syncComplete();
          if ((draft.type === "node" || draft.type === "axis") && value.trim()) {
            submitDraft();
          }
        },
        onEnter
      );
      const labelControl = textInput(
        draft.label,
        "显示文字（可留空）",
        (value) => {
          draft.label = value;
        },
        `link:${index}:label`,
        onEnter
      );
      const hasTarget = Boolean(draft.target.trim());
      saveButton = h(
        "button",
        {
          class: "btn btn-small btn-primary",
          type: "button",
          disabled: !hasTarget,
          onclick: submitDraft
        },
        "添加"
      );
      openButton = h(
        "button",
        {
          class: "btn btn-small",
          type: "button",
          disabled: !hasTarget,
          onclick: () => {
            const target = draft.target.trim();
            if (!target) return;
            hooks.onFollowLink(
              { type: draft.type, target, label: draft.label },
              draft.nodeId
            );
          }
        },
        "打开"
      );
      row.classList.toggle("is-incomplete", !hasTarget);
      row.appendChild(
        h("div", { class: "panel-link-head" }, [
          typeControl,
          h(
            "button",
            {
              class: "icon-btn",
              type: "button",
              title: "取消新增链接",
              "aria-label": "取消新增链接",
              onclick: () => {
                draftLink = null;
                render();
              }
            },
            "×"
          )
        ])
      );
      row.appendChild(targetControl);
      row.appendChild(labelControl);
      row.appendChild(h("div", { class: "panel-actions" }, [saveButton, openButton]));
      row.appendChild(
        h("span", { class: "panel-link-hint" }, "请先填写链接目标，填好后保存链接")
      );
      return row;
    }
    function nodePanel(node) {
      const loc = store.locate(node.id);
      const subtree = store.subtreeIds(node.id).length - 1;
      const activeDraft = draftLink && draftLink.nodeId === node.id ? draftLink : null;
      const linkItems = node.links.map((_, index) => linkRow(node.id, index));
      if (activeDraft) {
        linkItems.push(draftLinkRow(activeDraft, node.links.length));
      }
      return [
        h("h2", { class: "panel-title" }, "节点"),
        field(
          "标题",
          textInput(
            node.title,
            "例如：出发",
            (value) => {
              store.setField(node.id, "title", value, "panel");
              notifyEdited();
            },
            "title"
          )
        ),
        field(
          "时刻",
          textInput(
            node.time,
            "例如：2026-03-01 09:30",
            (value) => {
              store.setField(node.id, "time", value, "panel");
              notifyEdited();
            },
            "time"
          ),
          "只是备注文字，不影响排序"
        ),
        field(
          "正文",
          textArea(
            node.body,
            "补充说明…",
            (value) => {
              store.setField(node.id, "body", value, "panel");
              notifyEdited();
            },
            "body"
          )
        ),
        field(
          "标记色",
          swatchRow(node.color, autoColorOf(store, node.id), store.viewState.theme, (value) => {
            store.setField(node.id, "color", value, "panel");
          }),
          "默认跟随所在分支的颜色；可以单独指定"
        ),
        h("div", { class: "panel-section" }, [
          h("div", { class: "panel-section-head" }, [
            h("span", { class: "field-label" }, `媒体（${node.media.length}）`),
            h("span", { class: "panel-section-actions" }, [
              h(
                "button",
                {
                  class: "btn btn-small",
                  type: "button",
                  onclick: () => hooks.onRequestImportMedia(node.id, "image")
                },
                "＋ 图片"
              ),
              h(
                "button",
                {
                  class: "btn btn-small",
                  type: "button",
                  onclick: () => hooks.onRequestImportMedia(node.id, "av")
                },
                "＋ 视频 / 音频"
              )
            ])
          ]),
          node.media.length > 0 ? h(
            "ul",
            { class: "panel-images" },
            node.media.map((_, index) => mediaRow(node, index))
          ) : h("p", { class: "panel-hint" }, "可以把图片、视频、音频文件直接拖到节点上")
        ]),
        h("div", { class: "panel-section" }, [
          h("div", { class: "panel-section-head" }, [
            h("span", { class: "field-label" }, `链接（${node.links.length}）`),
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => {
                  if (!draftLink || draftLink.nodeId !== node.id) {
                    draftLink = {
                      nodeId: node.id,
                      type: "web",
                      target: "",
                      label: ""
                    };
                    render();
                  }
                  focusDraftTarget(node.links.length);
                }
              },
              "＋ 链接"
            )
          ]),
          linkItems.length > 0 ? h("ul", { class: "panel-links" }, linkItems) : h(
            "p",
            { class: "panel-hint" },
            "可以链接到网页、别的节点、时间轴或本地文件"
          )
        ]),
        h("div", { class: "panel-section" }, [
          h("div", { class: "panel-section-head" }, [
            h("span", { class: "field-label" }, `子节点（${node.children.length}）`),
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => {
                  store.addChild(node.id);
                }
              },
              "＋ 子节点"
            )
          ]),
          h(
            "p",
            { class: "panel-hint" },
            loc?.parentId ? "它是一个子节点" : "它是这条时间轴的顶层节点"
          )
        ]),
        h("div", { class: "panel-footer" }, [
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              onclick: () => {
                store.addSiblingBefore(node.id);
              }
            },
            "在前面插入同级节点"
          ),
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              onclick: () => {
                store.addSibling(node.id);
              }
            },
            "在后面新增同级节点"
          ),
          h(
            "button",
            {
              class: "btn btn-small btn-danger",
              type: "button",
              onclick: () => hooks.onDeleteNodes([node.id])
            },
            subtree > 0 ? `删除（含 ${subtree} 个下级节点）` : "删除节点"
          )
        ])
      ];
    }
    function multiPanel(ids) {
      const idList = [...ids];
      const total = idList.reduce((sum, id) => sum + store.subtreeIds(id).length, 0);
      return [
        h("h2", { class: "panel-title" }, `已选 ${idList.length} 个节点`),
        h(
          "p",
          { class: "panel-hint" },
          `连同下级节点共 ${total} 个。Ctrl+点击 加选，Shift+点击 范围选择。`
        ),
        field(
          "统一标记色",
          swatchRow("", branchColor(0, store.viewState.theme), store.viewState.theme, (value) => {
            store.setColorForNodes(idList, value);
          })
        ),
        h("div", { class: "panel-section" }, [
          h("span", { class: "field-label" }, "批量操作"),
          h("div", { class: "panel-actions" }, [
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => hooks.onCopyNodes(idList)
              },
              "复制"
            ),
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => hooks.onCutNodes(idList)
              },
              "剪切"
            ),
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => hooks.onDuplicateNodes(idList)
              },
              "原地复制"
            ),
            h(
              "button",
              {
                class: "btn btn-small btn-danger",
                type: "button",
                onclick: () => hooks.onDeleteNodes(idList)
              },
              `删除这 ${idList.length} 个`
            )
          ])
        ]),
        h("p", { class: "panel-hint" }, "把选中的节点拖到别的位置，可以整批移动。")
      ];
    }
    function axisPanel(axisId) {
      const found = store.findAxis(axisId);
      if (!found) return projectPanel();
      const { axis, page, index } = found;
      const onlyOneAxis = page.axes.length <= 1;
      const isFav = store.isFavoriteAxis(axisId);
      return [
        h("h2", { class: "panel-title" }, "时间轴"),
        field(
          "名称",
          textInput(
            axis.title,
            "时间轴名称",
            (value) => {
              store.setAxisTitle(axisId, value, "panel");
              notifyEdited();
            },
            "axis-title"
          )
        ),
        h(
          "p",
          { class: "panel-hint" },
          `${axis.nodes.length} 个顶层节点 · 所在页面：${page.title}`
        ),
        h("div", { class: "panel-section" }, [
          h("div", { class: "panel-actions" }, [
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                onclick: () => {
                  store.addNodeToAxis(axisId);
                }
              },
              "＋ 在末尾新增节点"
            ),
            h(
              "button",
              {
                class: `btn btn-small${isFav ? " is-fav" : ""}`,
                type: "button",
                onclick: () => {
                  store.toggleFavoriteAxis(axisId);
                }
              },
              isFav ? "★ 已收藏" : "☆ 收藏时间轴"
            )
          ])
        ]),
        h("div", { class: "panel-footer" }, [
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              disabled: index === 0,
              onclick: () => {
                store.moveAxis(axisId, index - 1);
              }
            },
            "上移"
          ),
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              disabled: index === page.axes.length - 1,
              onclick: () => {
                store.moveAxis(axisId, index + 1);
              }
            },
            "下移"
          ),
          h(
            "button",
            {
              class: "btn btn-small btn-danger",
              type: "button",
              disabled: onlyOneAxis,
              title: onlyOneAxis ? "每个页面至少保留一条时间轴" : "",
              onclick: () => hooks.onDeleteAxis(axisId)
            },
            "删除时间轴"
          )
        ])
      ];
    }
    function assetSummary() {
      const project = store.project;
      const ids = Object.keys(project.assets);
      const embedded = ids.filter((id) => project.assets[id]?.mode === "embed");
      const pathOnly = ids.filter((id) => project.assets[id]?.mode === "path");
      const missing = assets.missingIds(project);
      const linkedPath = pathOnly.filter((id) => assets.has(id));
      return h("div", { class: "panel-section" }, [
        h("div", { class: "panel-section-head" }, [
          h("span", { class: "field-label" }, `素材（${ids.length}）`)
        ]),
        h(
          "p",
          { class: "panel-hint" },
          `嵌入 ${embedded.length} 个，约 ${formatSize(assets.embeddedSize(project))}；仅路径 ${pathOnly.length} 个` + (missing.length > 0 ? `，其中 ${missing.length} 个未关联` : "")
        ),
        h("div", { class: "panel-actions" }, [
          missing.length > 0 ? h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              onclick: () => hooks.onRequestRelinkAssets()
            },
            "重新关联缺失素材"
          ) : null,
          linkedPath.length > 0 ? h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              title: "把本次会话里已关联的路径素材写进项目包",
              onclick: () => hooks.onRequestEmbedPathAssets(linkedPath)
            },
            `把 ${linkedPath.length} 个路径素材嵌入项目`
          ) : null
        ])
      ]);
    }
    function projectPanel() {
      const page = store.activePage();
      const totalAxes = store.project.pages.reduce((sum, p) => sum + p.axes.length, 0);
      const onlyOnePage = store.project.pages.length <= 1;
      return [
        h("h2", { class: "panel-title" }, "项目"),
        field(
          "项目名",
          textInput(
            store.project.meta.title,
            "未命名项目",
            (value) => {
              store.setProjectTitle(value, "panel");
              notifyEdited();
            },
            "project-title"
          )
        ),
        field(
          "当前页面",
          textInput(
            page.title,
            "页面名称",
            (value) => {
              store.setPageTitle(page.id, value, "panel");
              notifyEdited();
            },
            "page-title"
          )
        ),
        h(
          "p",
          { class: "panel-hint" },
          `共 ${store.project.pages.length} 页、${totalAxes} 条时间轴、${store.nodeCount()} 个节点。在左侧选中节点或时间轴，可在这里编辑它的内容。右键节点有更多操作。`
        ),
        assetSummary(),
        h("div", { class: "panel-footer" }, [
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              onclick: () => {
                store.addPage();
              }
            },
            "＋ 新页面"
          ),
          h(
            "button",
            {
              class: "btn btn-small btn-danger",
              type: "button",
              disabled: onlyOnePage,
              title: onlyOnePage ? "至少保留一个页面" : "",
              onclick: () => hooks.onDeletePage(page.id)
            },
            "删除当前页面"
          )
        ])
      ];
    }
    function render() {
      const { selection } = store;
      const validIds = selection.nodeIds.filter((id) => Boolean(store.findNode(id)));
      let parts;
      if (validIds.length > 1) {
        draftLink = null;
        parts = multiPanel(validIds);
      } else if (selection.nodeId) {
        const node = store.findNode(selection.nodeId);
        if (node) {
          if (draftLink && draftLink.nodeId !== node.id) {
            draftLink = null;
          }
          parts = nodePanel(node);
        } else {
          draftLink = null;
          parts = projectPanel();
        }
      } else if (selection.axisId && store.findAxis(selection.axisId)) {
        draftLink = null;
        parts = axisPanel(selection.axisId);
      } else {
        draftLink = null;
        parts = projectPanel();
      }
      clear(panelEl);
      panelEl.appendChild(h("div", { class: "panel-inner" }, parts));
    }
    return { render };
  }

  // src/ui/shell/toast.ts
  function createToast(toastEl) {
    let timer = null;
    function clearTimer() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }
    function hide() {
      clearTimer();
      toastEl.className = "toast";
    }
    function show(msg, opts) {
      const kind = opts?.kind && opts.kind !== "info" ? opts.kind : "";
      const action = opts?.action ?? null;
      const duration = opts?.duration ?? (action ? UNDO_TOAST_MS : TOAST_MS);
      clear(toastEl);
      toastEl.appendChild(h("span", { class: "toast-text" }, msg));
      if (action) {
        toastEl.appendChild(
          h(
            "button",
            {
              class: "toast-action",
              type: "button",
              onclick: () => {
                hide();
                action.onClick();
              }
            },
            action.label || "撤销"
          )
        );
      }
      const classes = ["toast", "is-visible"];
      if (kind === "warn") classes.push("toast-warn");
      else if (kind === "error") classes.push("toast-error");
      if (action) classes.push("toast-has-action");
      toastEl.className = classes.join(" ");
      clearTimer();
      timer = setTimeout(hide, duration);
    }
    return { show, hide };
  }

  // src/ui/shell/dialog.ts
  var isImeComposing3 = (ev) => ev.isComposing || ev.keyCode === 229;
  var FOCUSABLE_SELECTOR = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  var UPPER_OVERLAY_SELECTOR = ".overlay, .search-overlay, .menu, .help-overlay, .lightbox, .player-overlay";
  var dialogSeq = 0;
  function getFocusableElements(container) {
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
      (el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed"
    );
  }
  function hasOverlayAbove(overlay) {
    const children = Array.from(document.body.children);
    const topIdx = children.indexOf(overlay);
    if (topIdx < 0) return false;
    for (let i = topIdx + 1; i < children.length; i++) {
      const child = children[i];
      if (child instanceof HTMLElement && child.id !== "toast" && child.matches(UPPER_OVERLAY_SELECTOR)) {
        return true;
      }
    }
    return false;
  }
  function createDialog() {
    const stack = [];
    function syncModalState() {
      const top = stack[stack.length - 1] ?? null;
      document.body.classList.toggle("has-modal", Boolean(top));
      const children = Array.from(document.body.children);
      if (!top) {
        for (const child of children) {
          if (child instanceof HTMLElement && child.dataset.dialogInert === "1") {
            child.inert = false;
            delete child.dataset.dialogInert;
          }
        }
        return;
      }
      const topIdx = children.indexOf(top.overlay);
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!(child instanceof HTMLElement)) continue;
        const keepActive = child === top.overlay || child.matches(".menu, .search-overlay") || topIdx >= 0 && i > topIdx && child.id !== "toast";
        if (keepActive) {
          if (child.dataset.dialogInert === "1") {
            child.inert = false;
            delete child.dataset.dialogInert;
          }
        } else {
          child.inert = true;
          child.dataset.dialogInert = "1";
        }
      }
    }
    function onDocumentKeyDown(ev) {
      if (isImeComposing3(ev)) return;
      if (ev.key !== "Escape" && ev.key !== "Tab") return;
      const top = stack[stack.length - 1];
      if (!top) return;
      if (document.querySelector(".menu") || document.querySelector(".search-overlay")) return;
      if (hasOverlayAbove(top.overlay)) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        top.dismiss();
        return;
      }
      const focusables = getFocusableElements(top.box);
      if (focusables.length === 0) {
        ev.preventDefault();
        top.box.setAttribute("tabindex", "-1");
        top.box.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && top.box.contains(active);
      if (ev.shiftKey) {
        if (!inside || active === first) {
          ev.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        ev.preventDefault();
        first.focus();
      }
    }
    function pushEntry(entry) {
      if (stack.length === 0) {
        document.addEventListener("keydown", onDocumentKeyDown, true);
      }
      stack.push(entry);
    }
    function removeEntry(entry) {
      const idx = stack.indexOf(entry);
      if (idx >= 0) {
        stack.splice(idx, 1);
      }
      if (stack.length === 0) {
        document.removeEventListener("keydown", onDocumentKeyDown, true);
      }
    }
    function open(opts) {
      return new Promise((resolve) => {
        const dismissValue = opts.dismissValue === void 0 ? null : opts.dismissValue;
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        let closed = false;
        let pendingAction = false;
        const titleId = `dialog-title-${++dialogSeq}`;
        const buttons = opts.actions.map((action) => {
          const cls = [
            "btn",
            action.primary ? "btn-primary" : "",
            action.danger ? "btn-danger" : ""
          ].filter(Boolean).join(" ");
          return h(
            "button",
            {
              class: cls,
              type: "button",
              disabled: Boolean(action.disabled),
              onclick: () => {
                if (closed || pendingAction || action.disabled) return;
                if (opts.onAction) {
                  const outcome = opts.onAction(action.value);
                  if (outcome === false) return;
                  if (outcome instanceof Promise) {
                    pendingAction = true;
                    outcome.then((res) => {
                      pendingAction = false;
                      if (res !== false && !closed) {
                        close(action.value);
                      }
                    }).catch((err) => {
                      pendingAction = false;
                      console.error(err);
                    });
                    return;
                  }
                }
                close(action.value);
              }
            },
            action.label
          );
        });
        const boxClasses = ["dialog"];
        if (opts.wide) boxClasses.push("dialog-wide");
        if (opts.className) boxClasses.push(opts.className);
        const box = h(
          "div",
          {
            class: boxClasses.join(" "),
            role: "dialog",
            "aria-modal": "true",
            "aria-labelledby": titleId
          },
          [
            h("h2", { id: titleId, class: "dialog-title" }, opts.title || ""),
            h("div", { class: "dialog-body" }, opts.content ?? null),
            h("div", { class: "dialog-actions" }, buttons)
          ]
        );
        const overlay = h(
          "div",
          {
            class: "overlay",
            onmousedown: (ev) => {
              if (ev.target === overlay) {
                close(dismissValue);
              }
            }
          },
          box
        );
        const entry = {
          overlay,
          box,
          dismiss: () => close(dismissValue)
        };
        function close(value) {
          if (closed) return;
          closed = true;
          removeEntry(entry);
          if (overlay.parentNode) {
            overlay.parentNode.removeChild(overlay);
          }
          syncModalState();
          if (previousFocus && typeof previousFocus.focus === "function") {
            try {
              previousFocus.focus();
            } catch {
            }
          }
          resolve(value);
        }
        pushEntry(entry);
        document.body.appendChild(overlay);
        syncModalState();
        if (opts.onOpen) {
          opts.onOpen(box, close);
        }
        const focusTarget = box.querySelector("[data-autofocus]") ?? box.querySelector(".btn-primary:not(:disabled)") ?? buttons.find((btn) => !btn.disabled) ?? null;
        focusTarget?.focus();
      });
    }
    function confirm(opts) {
      return open({
        title: opts.title ?? "请确认",
        content: h("p", { class: "dialog-text" }, opts.message),
        actions: [
          { label: opts.cancelLabel ?? "取消", value: false },
          {
            label: opts.okLabel ?? "确定",
            value: true,
            primary: !opts.danger,
            danger: Boolean(opts.danger)
          }
        ],
        dismissValue: false
      });
    }
    async function alert(opts) {
      await open({
        title: opts.title ?? "提示",
        content: h("p", { class: "dialog-text" }, opts.message),
        actions: [{ label: opts.okLabel ?? "知道了", value: true, primary: true }],
        dismissValue: true
      });
    }
    function closeAll() {
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        if (!top) break;
        top.dismiss();
      }
    }
    return {
      open,
      confirm,
      alert,
      get openCount() {
        return stack.length;
      },
      closeAll
    };
  }

  // src/ui/shell/menu.ts
  var isImeComposing4 = (ev) => ev.isComposing || ev.keyCode === 229;
  var VIEWPORT_MARGIN = 8;
  function createContextMenu() {
    let menuEl = null;
    function enabledButtons() {
      if (!menuEl) return [];
      return Array.from(
        menuEl.querySelectorAll(".menu-item:not(:disabled)")
      );
    }
    function close() {
      if (!menuEl) return;
      if (menuEl.parentNode) {
        menuEl.parentNode.removeChild(menuEl);
      }
      menuEl = null;
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("mousedown", onOutsideMouseDown, true);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("wheel", onWheel, true);
    }
    function onKeyDown(ev) {
      if (!menuEl) return;
      if (isImeComposing4(ev)) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        close();
        return;
      }
      const buttons = enabledButtons();
      if (buttons.length === 0) return;
      const active = document.activeElement;
      const at = active instanceof HTMLButtonElement ? buttons.indexOf(active) : -1;
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        ev.stopPropagation();
        const next = buttons[(at + 1) % buttons.length];
        next?.focus();
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        ev.stopPropagation();
        const next = buttons[(at - 1 + buttons.length) % buttons.length];
        next?.focus();
        return;
      }
      if (ev.key === "Enter" || ev.key === " ") {
        if (at >= 0) {
          ev.preventDefault();
          ev.stopPropagation();
          buttons[at]?.click();
        }
      }
    }
    function onOutsideMouseDown(ev) {
      if (!menuEl) return;
      const target = ev.target;
      if (target instanceof Node && menuEl.contains(target)) return;
      close();
    }
    function onWindowBlur() {
      close();
    }
    function onWheel() {
      close();
    }
    function open(x, y, items) {
      close();
      if (items.length === 0) return;
      const el = h(
        "div",
        { class: "menu", role: "menu" },
        items.map((item) => {
          if (item.separator) {
            return h("div", { class: "menu-separator", role: "separator" });
          }
          return h(
            "button",
            {
              class: `menu-item${item.danger ? " menu-item-danger" : ""}`,
              type: "button",
              role: "menuitem",
              disabled: Boolean(item.disabled),
              onclick: () => {
                close();
                item.onClick();
              }
            },
            [
              h("span", { class: "menu-label" }, item.label),
              item.hint ? h("span", { class: "menu-hint" }, item.hint) : null
            ]
          );
        })
      );
      menuEl = el;
      document.body.appendChild(el);
      const rect = el.getBoundingClientRect();
      const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - rect.width - VIEWPORT_MARGIN);
      const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - rect.height - VIEWPORT_MARGIN);
      const left = Math.min(Math.max(VIEWPORT_MARGIN, x), maxLeft);
      const top = Math.min(Math.max(VIEWPORT_MARGIN, y), maxTop);
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      document.addEventListener("keydown", onKeyDown, true);
      document.addEventListener("mousedown", onOutsideMouseDown, true);
      window.addEventListener("blur", onWindowBlur);
      document.addEventListener("wheel", onWheel, true);
      const first = enabledButtons()[0];
      first?.focus();
    }
    return {
      open,
      close,
      get isOpen() {
        return menuEl !== null;
      }
    };
  }

  // src/ui/shell/tabs.ts
  var isImeComposing5 = (ev) => ev.isComposing || ev.keyCode === 229;
  function createPageTabs(tabsEl, store, hooks) {
    const labelByPageId = /* @__PURE__ */ new Map();
    let activeRename = null;
    let lastActivePageId = null;
    let draggingPageId = null;
    let dropTarget = null;
    let scrollFrame = 0;
    let scrollDeltaX = 0;
    const TAB_SCROLL_ZONE = 36;
    const TAB_SCROLL_MAX = 14;
    function stopTabAutoScroll() {
      if (scrollFrame) {
        cancelAnimationFrame(scrollFrame);
        scrollFrame = 0;
      }
      scrollDeltaX = 0;
    }
    function tickTabScroll() {
      scrollFrame = 0;
      if (!draggingPageId || !scrollDeltaX) return;
      tabsEl.scrollLeft += scrollDeltaX;
      scrollFrame = requestAnimationFrame(tickTabScroll);
    }
    function updateTabAutoScroll(clientX) {
      if (tabsEl.scrollWidth <= tabsEl.clientWidth) {
        stopTabAutoScroll();
        return;
      }
      const rect = tabsEl.getBoundingClientRect();
      let dx = 0;
      if (clientX - rect.left < TAB_SCROLL_ZONE) {
        const ratio = 1 - Math.max(0, clientX - rect.left) / TAB_SCROLL_ZONE;
        dx = -Math.round(ratio * TAB_SCROLL_MAX);
      } else if (rect.right - clientX < TAB_SCROLL_ZONE) {
        const ratio = 1 - Math.max(0, rect.right - clientX) / TAB_SCROLL_ZONE;
        dx = Math.round(ratio * TAB_SCROLL_MAX);
      }
      scrollDeltaX = dx;
      if (dx && !scrollFrame) {
        scrollFrame = requestAnimationFrame(tickTabScroll);
      } else if (!dx) {
        stopTabAutoScroll();
      }
    }
    function clearDropTarget() {
      if (!dropTarget) return;
      dropTarget.el.classList.remove("tab-drop-before", "tab-drop-after");
      dropTarget = null;
    }
    function clearDragState() {
      clearDropTarget();
      stopTabAutoScroll();
      if (draggingPageId) {
        const els = tabsEl.querySelectorAll(".tab.is-dragging");
        for (let i = 0; i < els.length; i++) {
          els[i].classList.remove("is-dragging");
        }
        draggingPageId = null;
      }
    }
    function onDragOver(ev) {
      if (!draggingPageId) return;
      updateTabAutoScroll(ev.clientX);
      const target = ev.target instanceof Element ? ev.target : null;
      const tabEl = target?.closest(".tab[data-page-id]");
      const targetPageId = tabEl?.dataset.pageId;
      if (!tabEl || !targetPageId || targetPageId === draggingPageId) {
        clearDropTarget();
        return;
      }
      ev.preventDefault();
      if (ev.dataTransfer) {
        ev.dataTransfer.dropEffect = "move";
      }
      const rect = tabEl.getBoundingClientRect();
      const zone = ev.clientX < rect.left + rect.width / 2 ? "before" : "after";
      if (dropTarget && dropTarget.el === tabEl && dropTarget.zone === zone) return;
      clearDropTarget();
      tabEl.classList.add(zone === "before" ? "tab-drop-before" : "tab-drop-after");
      dropTarget = { el: tabEl, pageId: targetPageId, zone };
    }
    function onDrop(ev) {
      if (!draggingPageId) return;
      ev.preventDefault();
      const dragId = draggingPageId;
      const target = ev.target instanceof Element ? ev.target : null;
      const tabEl = target?.closest(".tab[data-page-id]");
      const targetPageId = dropTarget?.pageId ?? tabEl?.dataset.pageId ?? null;
      let zone = dropTarget?.zone ?? "before";
      if (!dropTarget && tabEl) {
        const rect = tabEl.getBoundingClientRect();
        zone = ev.clientX < rect.left + rect.width / 2 ? "before" : "after";
      }
      clearDragState();
      if (!targetPageId || targetPageId === dragId) return;
      const pages = store.project.pages;
      const fromIdx = pages.findIndex((p) => p.id === dragId);
      const targetIdx = pages.findIndex((p) => p.id === targetPageId);
      if (fromIdx < 0 || targetIdx < 0) return;
      const toIdx = zone === "before" ? fromIdx < targetIdx ? targetIdx - 1 : targetIdx : fromIdx < targetIdx ? targetIdx : targetIdx + 1;
      store.movePage(dragId, toIdx);
    }
    function onDragLeave(ev) {
      const related = ev.relatedTarget instanceof Node ? ev.relatedTarget : null;
      if (!related || !tabsEl.contains(related)) {
        clearDropTarget();
        stopTabAutoScroll();
      }
    }
    function onDragEnd() {
      clearDragState();
    }
    function onWheel(ev) {
      if (tabsEl.scrollWidth <= tabsEl.clientWidth) return;
      const raw = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (!raw) return;
      const unit = ev.deltaMode === 1 ? 20 : ev.deltaMode === 2 ? tabsEl.clientWidth : 1;
      ev.preventDefault();
      tabsEl.scrollLeft += raw * unit;
    }
    tabsEl.addEventListener("wheel", onWheel, { passive: false });
    tabsEl.addEventListener("dragover", onDragOver);
    tabsEl.addEventListener("drop", onDrop);
    tabsEl.addEventListener("dragleave", onDragLeave);
    tabsEl.addEventListener("dragend", onDragEnd);
    function beginRename(pageId, labelEl) {
      const page = store.findPage(pageId);
      if (!page || !labelEl.parentNode) return;
      if (activeRename) {
        activeRename(true);
      }
      const originalTitle = page.title;
      const input = h("input", {
        class: "rename-input tab-rename",
        type: "text",
        value: originalTitle,
        placeholder: "页面名称"
      });
      let done = false;
      const finish = (save) => {
        if (done) return false;
        done = true;
        if (activeRename === finish) {
          activeRename = null;
        }
        const value = input.value.trim();
        let changed = false;
        if (save && value && value !== originalTitle && store.findPage(pageId)) {
          changed = store.setPageTitle(pageId, value, "action");
        }
        if (input.parentNode) {
          const ownerTab2 = input.closest(".tab");
          if (ownerTab2) ownerTab2.draggable = true;
          const fresh = store.findPage(pageId);
          labelEl.textContent = fresh?.title || "未命名页面";
          input.parentNode.replaceChild(labelEl, input);
        }
        return changed;
      };
      input.addEventListener("keydown", (ev) => {
        if (isImeComposing5(ev)) return;
        if (ev.key === "Enter") {
          ev.preventDefault();
          finish(true);
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          finish(false);
        }
        ev.stopPropagation();
      });
      input.addEventListener("blur", () => {
        finish(true);
      });
      input.addEventListener("contextmenu", (ev) => {
        ev.stopPropagation();
      });
      activeRename = finish;
      const ownerTab = labelEl.closest(".tab");
      if (ownerTab) ownerTab.draggable = false;
      labelEl.parentNode.replaceChild(input, labelEl);
      input.focus();
      input.select();
    }
    function render() {
      clearDragState();
      clear(tabsEl);
      labelByPageId.clear();
      activeRename = null;
      const project = store.project;
      const activePageId = store.viewState.activePage;
      const showClose = project.pages.length > 1;
      let activeTabEl = null;
      for (const page of project.pages) {
        const isActive = page.id === activePageId;
        const pageId = page.id;
        const label = h(
          "button",
          {
            class: "tab-label",
            type: "button",
            title: `${page.title}（双击改名，右键更多操作）`,
            onclick: () => {
              store.setActivePage(pageId);
            },
            ondblclick: (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              beginRename(pageId, label);
            }
          },
          page.title || "未命名页面"
        );
        labelByPageId.set(pageId, label);
        const tab = h(
          "div",
          {
            class: `tab${isActive ? " is-active" : ""}`,
            dataset: { pageId },
            draggable: true,
            ondragstart: (ev) => {
              const target = ev.target instanceof Element ? ev.target : null;
              if (target?.closest(".rename-input, .tab-close")) {
                ev.preventDefault();
                return;
              }
              draggingPageId = pageId;
              tab.classList.add("is-dragging");
              if (ev.dataTransfer) {
                ev.dataTransfer.effectAllowed = "move";
                ev.dataTransfer.setData("application/x-tl-page", pageId);
              }
            },
            oncontextmenu: (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              hooks.onOpenPageTabContextMenu(ev, pageId);
            }
          },
          [
            label,
            showClose && isActive ? h(
              "button",
              {
                class: "tab-close",
                type: "button",
                title: "删除这个页面",
                "aria-label": `删除页面「${page.title}」`,
                onclick: () => {
                  hooks.onDeletePage(pageId);
                }
              },
              "×"
            ) : null
          ]
        );
        if (isActive) {
          activeTabEl = tab;
        }
        tabsEl.appendChild(tab);
      }
      tabsEl.appendChild(
        h(
          "button",
          {
            class: "tab-add",
            type: "button",
            title: "新增页面",
            "aria-label": "新增页面",
            onclick: () => {
              store.addPage();
            }
          },
          "＋"
        )
      );
      if (activePageId !== lastActivePageId) {
        lastActivePageId = activePageId;
        if (activeTabEl && typeof activeTabEl.scrollIntoView === "function") {
          try {
            activeTabEl.scrollIntoView({ block: "nearest", inline: "nearest" });
          } catch {
          }
        }
      }
    }
    function startRename(pageId) {
      const label = labelByPageId.get(pageId);
      if (!label) return;
      beginRename(pageId, label);
    }
    function commitRename() {
      if (!activeRename) return false;
      return activeRename(true);
    }
    function destroy() {
      clearDragState();
      tabsEl.removeEventListener("wheel", onWheel);
      tabsEl.removeEventListener("dragover", onDragOver);
      tabsEl.removeEventListener("drop", onDrop);
      tabsEl.removeEventListener("dragleave", onDragLeave);
      tabsEl.removeEventListener("dragend", onDragEnd);
    }
    return { render, startRename, commitRename, destroy };
  }

  // src/ui/shell/topbar-status.ts
  var HIDE_TIPS_STORAGE_KEY = "timeline-edit.ui.hideStatusTips";
  function loadTipsHidden() {
    try {
      return window.localStorage.getItem(HIDE_TIPS_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }
  function saveTipsHidden(hidden) {
    try {
      window.localStorage.setItem(HIDE_TIPS_STORAGE_KEY, hidden ? "1" : "0");
    } catch {
    }
  }
  function createTopbarAndStatus(opts) {
    const {
      store,
      assets,
      getFileName,
      getDraftSavedHint,
      getAutoSaveEnabled,
      getHasAutoDraft,
      getShortcuts,
      getZoomPercent
    } = opts;
    const projectNameEl = document.getElementById("project-name");
    const btnNew = document.getElementById("btn-new");
    const btnOpen = document.getElementById("btn-open");
    const btnSave = document.getElementById("btn-save");
    const btnFileSave = document.getElementById("btn-file-save");
    const btnSaveAs = document.getElementById("btn-save-as");
    const btnDrafts = document.getElementById("btn-drafts");
    const btnAutoSaveToggle = document.getElementById("btn-autosave-toggle");
    const autoSaveCheckMark = document.getElementById("autosave-check-mark");
    const draftsAutoBadge = document.getElementById("drafts-auto-badge");
    const btnUndo = document.getElementById("btn-undo");
    const btnRedo = document.getElementById("btn-redo");
    const btnSearch = document.getElementById("btn-search");
    const searchKbdHint = document.getElementById("search-kbd-hint");
    const btnVertical = document.getElementById("btn-vertical");
    const btnHorizontal = document.getElementById("btn-horizontal");
    const btnFishbone = document.getElementById("btn-fishbone");
    const selConnector = document.getElementById("sel-connector");
    const fileMenuPopover = document.getElementById("file-menu-popover");
    const viewMenuPopover = document.getElementById("view-menu-popover");
    const currentThemeLabel = document.getElementById("current-theme-label");
    const currentThemeDots = document.getElementById("current-theme-dots");
    const btnFavorites = document.getElementById("btn-favorites");
    const favoritesCountEl = document.getElementById("favorites-count");
    const btnZoomOut = document.getElementById("btn-zoom-out");
    const btnZoomIn = document.getElementById("btn-zoom-in");
    const btnZoomReset = document.getElementById("btn-zoom-reset");
    const btnHelp = document.getElementById("btn-help");
    const btnPrint = document.getElementById("btn-print");
    const statusEl = document.getElementById("status");
    const statusHelpEl = document.getElementById("statusbar-help");
    const btnTipsClose = document.getElementById("btn-status-tips-close");
    const btnTipsShow = document.getElementById("btn-status-tips-show");
    let tipsHidden = loadTipsHidden();
    if (selConnector) {
      clear(selConnector);
      for (const style of CONNECTOR_STYLES) {
        selConnector.appendChild(h("option", { value: style.id }, style.label));
      }
    }
    let lastInfo = {
      canUndo: store.canUndo(),
      canRedo: store.canRedo(),
      dirty: store.isDirty(),
      undoLabel: "",
      redoLabel: ""
    };
    function shortcutText(id) {
      const combo = getShortcuts()[id];
      return combo ? formatCombo(combo) : "";
    }
    function withShortcut(base, id) {
      const t = shortcutText(id);
      return t ? `${base}（${t}）` : base;
    }
    function syncUndoRedoTitles() {
      if (btnUndo) {
        const undoBase = lastInfo.canUndo && lastInfo.undoLabel ? `撤销「${lastInfo.undoLabel}」` : "撤销";
        btnUndo.title = withShortcut(undoBase, "edit.undo");
      }
      if (btnRedo) {
        const redoBase = lastInfo.canRedo && lastInfo.redoLabel ? `重做「${lastInfo.redoLabel}」` : "重做";
        btnRedo.title = withShortcut(redoBase, "edit.redo");
      }
    }
    function syncZoomLabel() {
      if (!btnZoomReset) return;
      const percent = Math.round(getZoomPercent());
      btnZoomReset.textContent = `${percent}%`;
      const key = shortcutText("zoom.reset");
      if (percent === 100) {
        btnZoomReset.title = key ? `当前 100%（${key} 恢复）` : "当前 100%";
      } else {
        btnZoomReset.title = key ? `当前 ${percent}%，点一下恢复 100%（${key}）` : `当前 ${percent}%，点一下恢复 100%`;
      }
    }
    function tip(key, label) {
      return h("span", { class: "status-tip" }, [h("kbd", null, key), h("span", null, label)]);
    }
    function syncTipsVisibility() {
      if (statusHelpEl) statusHelpEl.hidden = tipsHidden;
      if (btnTipsClose) btnTipsClose.hidden = tipsHidden;
      if (btnTipsShow) btnTipsShow.hidden = !tipsHidden;
    }
    function renderStatusTips() {
      syncTipsVisibility();
      if (!statusHelpEl || tipsHidden) return;
      clear(statusHelpEl);
      const addAfter = shortcutText("node.addAfter");
      const addChild = shortcutText("node.addChild");
      const del = shortcutText("node.delete");
      const moveUp = shortcutText("node.moveUp");
      const moveDown = shortcutText("node.moveDown");
      const clearSel = shortcutText("selection.clear");
      const selCount = store.selectedIds().length;
      const items = [];
      if (selCount >= 2) {
        items.push(tip("拖拽", "批量移动"));
        if (moveUp && moveDown) {
          items.push(tip(`${moveUp}/${moveDown}`, "同级排序"));
        }
        if (del) {
          items.push(tip(del, "批量删除"));
        }
        if (clearSel) {
          items.push(tip(clearSel, "取消选择"));
        }
      } else if (selCount === 1) {
        if (addAfter) {
          items.push(tip(addAfter, "新增同级"));
        }
        if (addChild) {
          items.push(tip(addChild, "新增子级"));
        }
        items.push(tip("双击", "重命名"));
        items.push(tip("拖拽", "移动排序"));
        if (del) {
          items.push(tip(del, "删除"));
        }
      } else {
        items.push(tip("点击", "选中节点"));
        items.push(tip("Ctrl+点击", "多选"));
        items.push(tip("Alt+悬停", "插入节点"));
        items.push(tip("右键", "菜单"));
      }
      for (const item of items) {
        statusHelpEl.appendChild(item);
      }
    }
    function syncShortcutTitles() {
      if (btnNew) btnNew.title = withShortcut("新建项目", "project.new");
      if (btnOpen) btnOpen.title = withShortcut("打开本地项目", "project.open");
      if (btnSave) btnSave.title = withShortcut("保存", "project.save");
      if (btnFileSave) btnFileSave.title = withShortcut("保存", "project.save");
      if (btnSaveAs) btnSaveAs.title = withShortcut("另存为", "project.saveAs");
      if (btnDrafts) {
        btnDrafts.title = withShortcut(
          "草稿列表：保存当前为草稿、恢复或删除草稿",
          "drafts.open"
        );
      }
      if (btnSearch) btnSearch.title = withShortcut("搜索节点", "search.open");
      if (searchKbdHint) {
        const searchSc = shortcutText("search.open");
        searchKbdHint.textContent = searchSc;
        searchKbdHint.hidden = !searchSc;
      }
      if (fileMenuPopover) {
        fileMenuPopover.querySelectorAll(".popover-shortcut[data-sc]").forEach((el) => {
          const actionId = el.dataset.sc;
          const text = actionId ? shortcutText(actionId) : "";
          el.textContent = text;
          el.hidden = !text;
        });
      }
      if (btnZoomIn) btnZoomIn.title = withShortcut("放大", "zoom.in");
      if (btnZoomOut) btnZoomOut.title = withShortcut("缩小", "zoom.out");
      if (btnPrint) btnPrint.title = withShortcut("生成打印视图", "print.open");
      if (btnHelp) btnHelp.title = withShortcut("功能介绍与界面布局", "help.open");
      syncUndoRedoTitles();
      syncZoomLabel();
      renderStatusTips();
    }
    function renderToolbar() {
      if (btnUndo) btnUndo.disabled = !lastInfo.canUndo;
      if (btnRedo) btnRedo.disabled = !lastInfo.canRedo;
      const view = store.viewState.view;
      if (btnVertical) {
        btnVertical.classList.toggle("is-active", view === "vertical");
        btnVertical.setAttribute("aria-pressed", String(view === "vertical"));
      }
      if (btnHorizontal) {
        btnHorizontal.classList.toggle("is-active", view === "horizontal");
        btnHorizontal.setAttribute("aria-pressed", String(view === "horizontal"));
      }
      if (btnFishbone) {
        btnFishbone.classList.toggle("is-active", view === "fishbone");
        btnFishbone.setAttribute("aria-pressed", String(view === "fishbone"));
      }
      const allowed = allowedConnectorsForView(view);
      const activeConnector = effectiveConnectorForView(view, store.viewState.connector);
      if (selConnector) {
        selConnector.value = activeConnector;
        for (let i = 0; i < selConnector.options.length; i++) {
          const option = selConnector.options[i];
          const opt = option.value;
          const isAllowed = allowed.includes(opt);
          option.disabled = allowed.length > 0 && !isAllowed;
          option.hidden = allowed.length > 0 && !isAllowed;
        }
      }
      if (viewMenuPopover) {
        const grid = viewMenuPopover.querySelector(".connector-grid");
        const fixedNote = viewMenuPopover.querySelector("#connector-fixed-note");
        if (allowed.length === 0) {
          if (grid) grid.hidden = true;
          if (fixedNote) {
            fixedNote.textContent = "鱼骨斜折线（鱼骨图固定样式）";
            fixedNote.hidden = false;
          }
        } else {
          if (grid) grid.hidden = false;
          if (fixedNote) fixedNote.hidden = true;
          viewMenuPopover.querySelectorAll("[data-connector-opt]").forEach((btn) => {
            const opt = btn.dataset.connectorOpt;
            const isAllowed = Boolean(opt && allowed.includes(opt));
            btn.hidden = !isAllowed;
            btn.disabled = !isAllowed;
            const active = isAllowed && opt === activeConnector;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", String(active));
          });
        }
      }
      const theme = getNodeTheme(store.viewState.theme);
      if (currentThemeLabel) {
        currentThemeLabel.textContent = theme.label;
      }
      if (currentThemeDots) {
        clear(currentThemeDots);
        for (const color of theme.colors.slice(0, 6)) {
          currentThemeDots.appendChild(
            h("span", { class: "theme-dot", style: { background: color } })
          );
        }
      }
      const favCount = store.favoriteAxisIds().length;
      if (btnFavorites) {
        btnFavorites.classList.toggle("has-favorites", favCount > 0);
      }
      if (favoritesCountEl) {
        favoritesCountEl.textContent = String(favCount);
        favoritesCountEl.hidden = favCount === 0;
      }
      const autoSaveOn = getAutoSaveEnabled ? getAutoSaveEnabled() : true;
      if (btnAutoSaveToggle) {
        btnAutoSaveToggle.setAttribute("aria-checked", String(autoSaveOn));
        btnAutoSaveToggle.classList.toggle("is-checked", autoSaveOn);
      }
      if (autoSaveCheckMark) {
        autoSaveCheckMark.style.visibility = autoSaveOn ? "visible" : "hidden";
      }
      if (draftsAutoBadge) {
        draftsAutoBadge.hidden = !(getHasAutoDraft ? getHasAutoDraft() : false);
      }
      const fileName = getFileName();
      if (projectNameEl) {
        projectNameEl.textContent = store.project.meta.title || "未命名项目";
        projectNameEl.title = fileName ? `当前文件：${fileName}` : "尚未保存到文件";
      }
      syncUndoRedoTitles();
      syncZoomLabel();
    }
    function renderStatus() {
      if (!statusEl) return;
      const project = store.project;
      const page = store.activePage();
      const axisCount = project.pages.reduce((sum, p) => sum + p.axes.length, 0);
      const missingCount = assets.missingIds(project).length;
      const parts = [
        `${project.pages.length} 页`,
        `${axisCount} 条时间轴`,
        `${store.nodeCount()} 个节点`,
        `本页 ${page.axes.length} 条轴`
      ];
      if (missingCount > 0) {
        parts.push(`${missingCount} 个素材未关联`);
      }
      const savedAt = formatTime(store.lastSavedAt);
      if (lastInfo.dirty) {
        parts.push("已修改，尚未保存");
        if (savedAt) {
          parts.push(
            `${store.lastSavedKind === "draft" ? "上次存为草稿于 " : "上次保存于 "}${savedAt}`
          );
        }
      } else if (store.lastSavedKind === "draft") {
        parts.push("已保存为草稿");
        if (savedAt) {
          parts.push(`草稿保存于 ${savedAt}`);
        }
      } else {
        parts.push("已保存");
        if (savedAt) {
          parts.push(`上次保存于 ${savedAt}`);
        }
      }
      const draftHint = getDraftSavedHint?.();
      if (draftHint) {
        parts.push(draftHint);
      }
      const fileName = getFileName();
      if (fileName) {
        parts.push(fileName);
      }
      statusEl.textContent = parts.join(" · ");
      statusEl.classList.toggle("is-dirty", Boolean(lastInfo.dirty));
    }
    function render(info) {
      if (info) {
        lastInfo = info;
      } else {
        lastInfo = {
          canUndo: store.canUndo(),
          canRedo: store.canRedo(),
          dirty: store.isDirty(),
          undoLabel: lastInfo.canUndo ? lastInfo.undoLabel : "",
          redoLabel: lastInfo.canRedo ? lastInfo.redoLabel : ""
        };
      }
      renderToolbar();
      renderStatus();
      renderStatusTips();
    }
    function onCloseTipsClick() {
      tipsHidden = true;
      saveTipsHidden(true);
      syncTipsVisibility();
    }
    function onShowTipsClick() {
      tipsHidden = false;
      saveTipsHidden(false);
      renderStatusTips();
    }
    btnTipsClose?.addEventListener("click", onCloseTipsClick);
    btnTipsShow?.addEventListener("click", onShowTipsClick);
    syncShortcutTitles();
    function destroy() {
      btnTipsClose?.removeEventListener("click", onCloseTipsClick);
      btnTipsShow?.removeEventListener("click", onShowTipsClick);
    }
    return { render, syncShortcutTitles, destroy };
  }

  // src/ui/shell/search-modal.ts
  var isImeComposing6 = (ev) => ev.isComposing || ev.keyCode === 229;
  function createSearchModal(store, onGotoNode) {
    let overlayEl = null;
    let inputEl = null;
    let listEl = null;
    let scopeEl = null;
    let hintEl = null;
    let previousFocus = null;
    let results = [];
    let activeIndex = 0;
    let scope = "all";
    function close() {
      if (!overlayEl) return;
      if (overlayEl.parentNode) {
        overlayEl.parentNode.removeChild(overlayEl);
      }
      overlayEl = null;
      inputEl = null;
      listEl = null;
      scopeEl = null;
      hintEl = null;
      results = [];
      activeIndex = 0;
      document.removeEventListener("keydown", onKeyDown, true);
      if (previousFocus && typeof previousFocus.focus === "function") {
        try {
          previousFocus.focus();
        } catch {
        }
      }
      previousFocus = null;
    }
    function updateActiveHighlight() {
      if (!listEl) return;
      const rows = listEl.querySelectorAll(".search-item");
      rows.forEach((row, idx) => {
        const isActive = idx === activeIndex;
        row.classList.toggle("is-active", isActive);
        row.setAttribute("aria-selected", String(isActive));
      });
    }
    function moveActive(delta) {
      if (results.length === 0 || !listEl) return;
      activeIndex = (activeIndex + delta + results.length) % results.length;
      updateActiveHighlight();
      const row = listEl.querySelector(".search-item.is-active");
      row?.scrollIntoView?.({ block: "nearest" });
    }
    function choose(index) {
      const hit = results[index];
      if (!hit) return;
      close();
      onGotoNode(hit.nodeId);
    }
    function onKeyDown(ev) {
      if (!overlayEl) return;
      if (isImeComposing6(ev)) return;
      if (ev.key === "Escape") {
        if (document.querySelector(".menu")) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        close();
        return;
      }
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        ev.stopPropagation();
        moveActive(1);
        return;
      }
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        ev.stopPropagation();
        moveActive(-1);
        return;
      }
      if (ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        choose(activeIndex);
      }
    }
    function renderList() {
      if (!listEl || !hintEl) return;
      clear(listEl);
      const query = inputEl?.value ?? "";
      if (results.length === 0) {
        listEl.appendChild(
          h(
            "li",
            { class: "search-empty" },
            query.trim() ? "没有匹配的节点" : "输入关键词开始搜索"
          )
        );
        hintEl.textContent = "";
        return;
      }
      hintEl.textContent = `${results.length} 个结果`;
      const words = keywords(query);
      results.forEach((hit, index) => {
        const { node } = hit;
        const isActive = index === activeIndex;
        const item = h(
          "li",
          {
            class: `search-item${isActive ? " is-active" : ""}`,
            role: "option",
            "aria-selected": String(isActive),
            dataset: { index: String(index) },
            onclick: () => {
              choose(index);
            },
            onmousemove: () => {
              if (activeIndex === index) return;
              activeIndex = index;
              updateActiveHighlight();
            }
          },
          [
            h("div", { class: "search-item-main" }, [
              h("span", { class: "search-item-title" }, node.title || "未命名节点"),
              hit.fields.length > 0 ? h("span", { class: "search-item-fields" }, hit.fields.join(" / ")) : null
            ]),
            h("div", { class: "search-item-where" }, hit.where),
            node.body && hit.fields.includes("正文") ? h("div", { class: "search-item-excerpt" }, excerpt(node.body, words)) : null
          ]
        );
        listEl?.appendChild(item);
      });
    }
    function refresh() {
      if (!overlayEl || !inputEl) return;
      results = searchNodes(store.content, store.viewState.activePage, inputEl.value, {
        scope
      });
      activeIndex = 0;
      renderList();
    }
    function createScopeButton(value, label) {
      return h(
        "button",
        {
          class: `seg-btn${scope === value ? " is-active" : ""}`,
          type: "button",
          "aria-pressed": String(scope === value),
          dataset: { scope: value },
          onclick: () => {
            if (scope === value) return;
            scope = value;
            scopeEl?.querySelectorAll(".seg-btn").forEach((btn) => {
              const active = btn.dataset.scope === scope;
              btn.classList.toggle("is-active", active);
              btn.setAttribute("aria-pressed", String(active));
            });
            refresh();
            inputEl?.focus();
          }
        },
        label
      );
    }
    function open() {
      if (overlayEl) return;
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      results = [];
      activeIndex = 0;
      inputEl = h("input", {
        class: "search-input",
        type: "text",
        placeholder: "搜索标题、正文、时刻、链接…",
        "aria-label": "搜索节点",
        oninput: () => {
          refresh();
        }
      });
      listEl = h("ul", { class: "search-list", role: "listbox" });
      hintEl = h("span", { class: "search-hint" }, "");
      scopeEl = h("span", { class: "seg" }, [
        createScopeButton("all", "全部页面"),
        createScopeButton("page", "当前页面")
      ]);
      const box = h(
        "div",
        {
          class: "search-box",
          role: "dialog",
          "aria-modal": "true",
          "aria-label": "搜索节点"
        },
        [
          h("div", { class: "search-head" }, [inputEl, scopeEl]),
          listEl,
          h("div", { class: "search-foot" }, [
            hintEl,
            h("span", { class: "search-keys" }, "↑↓ 选择 · 回车 跳转 · Esc 关闭")
          ])
        ]
      );
      const overlay = h(
        "div",
        {
          class: "search-overlay",
          onmousedown: (ev) => {
            if (ev.target === overlay) {
              close();
            }
          }
        },
        box
      );
      overlayEl = overlay;
      document.body.appendChild(overlay);
      document.addEventListener("keydown", onKeyDown, true);
      renderList();
      inputEl.focus();
    }
    function toggle() {
      if (overlayEl) {
        close();
      } else {
        open();
      }
    }
    return {
      open,
      close,
      toggle,
      get isOpen() {
        return overlayEl !== null;
      }
    };
  }

  // src/ui/shell/topbar-popovers.ts
  var isImeComposing7 = (ev) => ev.isComposing || ev.keyCode === 229;
  var VIEWPORT_MARGIN2 = 8;
  var POPOVER_OFFSET_Y = 6;
  function createTopbarPopovers(opts) {
    const { store, dialog, menu, toast, onGotoAxis } = opts;
    const entries = /* @__PURE__ */ new Map();
    const specs = [
      { key: "file", triggerId: "btn-file-menu", popoverId: "file-menu-popover", align: "left" },
      { key: "view", triggerId: "btn-view-menu", popoverId: "view-menu-popover", align: "left" },
      { key: "favorites", triggerId: "btn-favorites", popoverId: "favorites-popover", align: "right" }
    ];
    for (const spec of specs) {
      const trigger = document.getElementById(spec.triggerId);
      const popover = document.getElementById(spec.popoverId);
      if (trigger && popover) {
        entries.set(spec.key, {
          key: spec.key,
          trigger,
          popover,
          align: spec.align
        });
      }
    }
    let activeKey = null;
    let globalListenersAttached = false;
    function attachGlobalListeners() {
      if (globalListenersAttached) return;
      globalListenersAttached = true;
      document.addEventListener("keydown", onKeyDown, true);
      document.addEventListener("mousedown", onOutsideMouseDown, true);
      window.addEventListener("blur", onWindowBlur);
      window.addEventListener("resize", onWindowResize);
    }
    function detachGlobalListeners() {
      if (!globalListenersAttached) return;
      globalListenersAttached = false;
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("mousedown", onOutsideMouseDown, true);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("resize", onWindowResize);
    }
    function close() {
      if (!activeKey) {
        detachGlobalListeners();
        return;
      }
      const entry = entries.get(activeKey);
      if (entry) {
        entry.popover.hidden = true;
        entry.trigger.setAttribute("aria-expanded", "false");
      }
      activeKey = null;
      detachGlobalListeners();
    }
    function onKeyDown(ev) {
      if (!activeKey) return;
      if (isImeComposing7(ev)) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        close();
      }
    }
    function onOutsideMouseDown(ev) {
      if (!activeKey) return;
      const entry = entries.get(activeKey);
      if (!entry) {
        close();
        return;
      }
      const target = ev.target;
      if (target instanceof Node && (entry.popover.contains(target) || entry.trigger.contains(target))) {
        return;
      }
      close();
    }
    function onWindowBlur() {
      close();
    }
    function onWindowResize() {
      close();
    }
    function positionPopover(entry) {
      const triggerRect = entry.trigger.getBoundingClientRect();
      const popRect = entry.popover.getBoundingClientRect();
      const rawLeft = entry.align === "right" ? triggerRect.right - popRect.width : triggerRect.left;
      const rawTop = triggerRect.bottom + POPOVER_OFFSET_Y;
      const maxLeft = Math.max(
        VIEWPORT_MARGIN2,
        window.innerWidth - popRect.width - VIEWPORT_MARGIN2
      );
      const maxTop = Math.max(
        VIEWPORT_MARGIN2,
        window.innerHeight - popRect.height - VIEWPORT_MARGIN2
      );
      const left = Math.min(Math.max(VIEWPORT_MARGIN2, rawLeft), maxLeft);
      const top = Math.min(Math.max(VIEWPORT_MARGIN2, rawTop), maxTop);
      entry.popover.style.position = "fixed";
      entry.popover.style.left = `${Math.round(left)}px`;
      entry.popover.style.top = `${Math.round(top)}px`;
    }
    function open(key) {
      const entry = entries.get(key);
      if (!entry) return;
      if (activeKey === key) {
        close();
        return;
      }
      close();
      menu.close();
      if (key === "favorites") {
        refreshFavorites();
      }
      entry.popover.hidden = false;
      entry.trigger.setAttribute("aria-expanded", "true");
      activeKey = key;
      positionPopover(entry);
      attachGlobalListeners();
    }
    function refreshFavorites() {
      const favPopover = entries.get("favorites")?.popover;
      if (!favPopover) return;
      let currentAxisId = null;
      if (store.selection.axisId && store.findAxis(store.selection.axisId)) {
        currentAxisId = store.selection.axisId;
      } else if (store.selection.nodeId) {
        const loc = store.locate(store.selection.nodeId);
        if (loc?.axisId && store.findAxis(loc.axisId)) {
          currentAxisId = loc.axisId;
        }
      }
      if (!currentAxisId) {
        currentAxisId = store.activePage().axes[0]?.id ?? null;
      }
      const favEntries = store.favoriteAxisIds().map((axisId) => ({ axisId, found: store.findAxis(axisId) })).filter(
        (item) => Boolean(item.found)
      );
      const curFound = currentAxisId ? store.findAxis(currentAxisId) : null;
      const quickBtn = currentAxisId && curFound ? (() => {
        const isFav = store.isFavoriteAxis(currentAxisId);
        const axisTitle = curFound.axis.title || "未命名时间轴";
        return h(
          "button",
          {
            class: "fav-quick-btn",
            type: "button",
            title: isFav ? `取消收藏「${axisTitle}」` : `收藏「${axisTitle}」`,
            onclick: () => {
              store.toggleFavoriteAxis(currentAxisId);
              refreshFavorites();
            }
          },
          isFav ? `★ 已收藏当前：${axisTitle}` : `☆ 收藏当前：${axisTitle}`
        );
      })() : null;
      const headEl = h("div", { class: "fav-head" }, [
        h("span", null, `已收藏的时间轴（${favEntries.length}）`),
        quickBtn
      ]);
      const bodyEl = favEntries.length === 0 ? h(
        "div",
        { class: "fav-empty" },
        "还没有收藏的时间轴。点击时间轴标题旁的 ☆ 或上方按钮即可收藏，方便跨页快速跳转。"
      ) : h(
        "ul",
        { class: "fav-list" },
        favEntries.map(
          ({ axisId, found }, index) => h("li", { class: "fav-item" }, [
            h(
              "button",
              {
                class: "fav-item-main",
                type: "button",
                onclick: () => {
                  close();
                  onGotoAxis(axisId);
                }
              },
              [
                h(
                  "span",
                  { class: "fav-item-title" },
                  found.axis.title || "未命名时间轴"
                ),
                h(
                  "span",
                  { class: "fav-item-meta" },
                  `${found.page.title || "未命名页面"} · ${found.axis.nodes.length} 个顶层节点`
                )
              ]
            ),
            index < 9 ? h("kbd", { class: "fav-item-kbd", title: `按 Alt+${index + 1} 快速跳转` }, `Alt+${index + 1}`) : null,
            h(
              "button",
              {
                class: "fav-item-star",
                type: "button",
                title: "取消收藏",
                "aria-label": "取消收藏",
                onclick: (ev) => {
                  ev.stopPropagation();
                  store.toggleFavoriteAxis(axisId);
                  refreshFavorites();
                }
              },
              "★"
            )
          ])
        )
      );
      clear(favPopover);
      favPopover.append(headEl, bodyEl);
    }
    function openThemeDialog() {
      const cardEntries = [];
      function syncCards() {
        const currentThemeId = store.getTheme();
        for (const item of cardEntries) {
          const active = item.id === currentThemeId;
          item.card.classList.toggle("is-active", active);
          item.card.setAttribute("aria-pressed", String(active));
          const existingBadge = item.head.querySelector(".theme-card-badge");
          if (active && !existingBadge) {
            item.head.appendChild(h("span", { class: "theme-card-badge" }, "当前使用"));
          } else if (!active && existingBadge) {
            existingBadge.remove();
          }
        }
      }
      const grid = h("div", { class: "theme-dialog-grid" });
      const initialThemeId = store.getTheme();
      for (const theme of NODE_THEMES) {
        const active = initialThemeId === theme.id;
        const head = h("div", { class: "theme-card-head" }, [
          h("span", { class: "theme-card-name" }, theme.label),
          active ? h("span", { class: "theme-card-badge" }, "当前使用") : null
        ]);
        const card = h(
          "button",
          {
            class: `theme-card${active ? " is-active" : ""}`,
            type: "button",
            dataset: { themeId: theme.id },
            "aria-pressed": String(active),
            onclick: () => {
              store.setTheme(theme.id);
              syncCards();
            }
          },
          [
            head,
            h("div", { class: "theme-card-desc" }, theme.desc),
            h(
              "div",
              { class: "theme-card-swatches" },
              theme.colors.map(
                (color) => h("span", { class: "theme-card-dot", style: { background: color } })
              )
            )
          ]
        );
        cardEntries.push({ id: theme.id, card, head });
        grid.appendChild(card);
      }
      const coloredNodeIds = Object.values(store.project.nodes).filter((node) => Boolean(node.color)).map((node) => node.id);
      const footEl = h("div", { class: "theme-dialog-foot" });
      if (coloredNodeIds.length > 0) {
        const note = h(
          "span",
          null,
          `当前有 ${coloredNodeIds.length} 个节点设置了手动标记色，会覆盖主题默认配色。`
        );
        const clearBtn = h(
          "button",
          {
            class: "btn btn-small",
            type: "button",
            style: { marginLeft: "8px" },
            onclick: () => {
              const cleared = store.setColorForNodes(coloredNodeIds, "");
              clear(footEl);
              footEl.textContent = cleared > 0 ? `已清除 ${cleared} 个节点的手动标记色，全部节点现在跟随主题配色。` : "所有节点当前均已跟随主题配色。";
              if (cleared > 0) {
                toast.show(`已清除 ${cleared} 个节点的手动标记色`);
              }
            }
          },
          "清除手动标记色（全部跟随主题）"
        );
        footEl.append(note, clearBtn);
      } else {
        footEl.textContent = "提示：未设置手动标记色的节点会自动跟随所选主题配色。";
      }
      void dialog.open({
        title: "节点颜色方案",
        content: [grid, footEl],
        wide: true,
        actions: [{ label: "完成", value: null, primary: true }],
        dismissValue: null
      });
    }
    const unbinders = [];
    for (const entry of entries.values()) {
      const onTriggerClick = () => {
        open(entry.key);
      };
      entry.trigger.addEventListener("click", onTriggerClick);
      unbinders.push(() => entry.trigger.removeEventListener("click", onTriggerClick));
    }
    const filePopover = entries.get("file")?.popover;
    if (filePopover) {
      const onFilePopoverClick = (ev) => {
        const target = ev.target;
        if (target instanceof Element && target.closest(".popover-item")) {
          close();
        }
      };
      filePopover.addEventListener("click", onFilePopoverClick);
      unbinders.push(() => filePopover.removeEventListener("click", onFilePopoverClick));
    }
    const themeBtn = document.getElementById("btn-theme");
    if (themeBtn) {
      const onThemeClick = () => {
        close();
        openThemeDialog();
      };
      themeBtn.addEventListener("click", onThemeClick);
      unbinders.push(() => themeBtn.removeEventListener("click", onThemeClick));
    }
    function destroy() {
      close();
      for (const off of unbinders) off();
    }
    return {
      close,
      refreshFavorites,
      openThemeDialog,
      get isOpen() {
        return activeKey !== null;
      },
      destroy
    };
  }

  // src/ui/shell/panel-resizer.ts
  var STORAGE_KEY = "timeline-edit.ui.panelLayout";
  var DEFAULT_WIDTH = 320;
  var MIN_WIDTH = 240;
  var MAX_ABS_WIDTH = 720;
  var MAX_RATIO = 0.6;
  var COLLAPSE_THRESHOLD = 120;
  function loadLayoutState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { width: DEFAULT_WIDTH, collapsed: false };
      const parsed = JSON.parse(raw);
      const width = parsed && typeof parsed.width === "number" && Number.isFinite(parsed.width) ? parsed.width : DEFAULT_WIDTH;
      const collapsed = Boolean(parsed && parsed.collapsed === true);
      return { width, collapsed };
    } catch {
      return { width: DEFAULT_WIDTH, collapsed: false };
    }
  }
  function saveLayoutState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
    }
  }
  function createPanelResizer(workspaceEl, resizerEl, toggleBtnEl, panelEl) {
    const initial = loadLayoutState();
    let width = initial.width;
    let collapsed = initial.collapsed;
    let dragging = false;
    let activePointerId = null;
    function maxWidth() {
      const w = workspaceEl.clientWidth || window.innerWidth;
      return Math.max(MIN_WIDTH, Math.min(MAX_ABS_WIDTH, Math.floor(w * MAX_RATIO)));
    }
    function clampWidth(val) {
      return Math.max(MIN_WIDTH, Math.min(maxWidth(), Math.round(val)));
    }
    function apply() {
      width = clampWidth(width);
      workspaceEl.style.setProperty("--panel-w", `${width}px`);
      workspaceEl.classList.toggle("is-panel-collapsed", collapsed);
      const toggleLabel = collapsed ? "展开属性面板" : "收起属性面板";
      toggleBtnEl.title = toggleLabel;
      toggleBtnEl.setAttribute("aria-label", toggleLabel);
      toggleBtnEl.setAttribute("aria-expanded", String(!collapsed));
      resizerEl.setAttribute("aria-valuemin", String(MIN_WIDTH));
      resizerEl.setAttribute("aria-valuemax", String(maxWidth()));
      resizerEl.setAttribute("aria-valuenow", String(collapsed ? 0 : width));
      panelEl.setAttribute("aria-hidden", String(collapsed));
    }
    function save() {
      saveLayoutState({ width, collapsed });
    }
    function onPointerDown(ev) {
      if (ev.button !== 0) return;
      if (ev.target instanceof Node && toggleBtnEl.contains(ev.target)) return;
      ev.preventDefault();
      dragging = true;
      activePointerId = ev.pointerId;
      document.body.classList.add("is-resizing-panel");
      try {
        resizerEl.setPointerCapture(ev.pointerId);
      } catch {
      }
    }
    function onPointerMove(ev) {
      if (!dragging || ev.pointerId !== activePointerId) return;
      const rawW = workspaceEl.getBoundingClientRect().right - ev.clientX;
      if (rawW < COLLAPSE_THRESHOLD) {
        collapsed = true;
      } else {
        collapsed = false;
        width = clampWidth(rawW);
      }
      apply();
    }
    function finishDrag(ev) {
      if (!dragging || ev.pointerId !== activePointerId) return;
      dragging = false;
      activePointerId = null;
      document.body.classList.remove("is-resizing-panel");
      try {
        if (resizerEl.hasPointerCapture(ev.pointerId)) {
          resizerEl.releasePointerCapture(ev.pointerId);
        }
      } catch {
      }
      save();
    }
    function onDblClick(ev) {
      if (ev.target instanceof Node && toggleBtnEl.contains(ev.target)) return;
      collapsed = false;
      width = DEFAULT_WIDTH;
      apply();
      save();
    }
    function onToggleClick(ev) {
      ev.stopPropagation();
      collapsed = !collapsed;
      apply();
      save();
    }
    function onKeyDown(ev) {
      if (ev.target !== resizerEl) return;
      const step = ev.shiftKey ? 48 : 16;
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        ev.stopPropagation();
        collapsed = false;
        width = clampWidth(width + step);
        apply();
        save();
        return;
      }
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        ev.stopPropagation();
        width = clampWidth(width - step);
        apply();
        save();
        return;
      }
      if (ev.key === "Home") {
        ev.preventDefault();
        ev.stopPropagation();
        collapsed = false;
        width = DEFAULT_WIDTH;
        apply();
        save();
        return;
      }
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        collapsed = !collapsed;
        apply();
        save();
      }
    }
    function onWindowResize() {
      apply();
    }
    resizerEl.addEventListener("pointerdown", onPointerDown);
    resizerEl.addEventListener("pointermove", onPointerMove);
    resizerEl.addEventListener("pointerup", finishDrag);
    resizerEl.addEventListener("pointercancel", finishDrag);
    resizerEl.addEventListener("dblclick", onDblClick);
    resizerEl.addEventListener("keydown", onKeyDown);
    toggleBtnEl.addEventListener("click", onToggleClick);
    window.addEventListener("resize", onWindowResize);
    apply();
    function setCollapsed(next) {
      collapsed = Boolean(next);
      apply();
      save();
    }
    function setWidth(nextWidth) {
      if (!Number.isFinite(nextWidth)) return;
      collapsed = false;
      width = clampWidth(nextWidth);
      apply();
      save();
    }
    function reset() {
      collapsed = false;
      width = DEFAULT_WIDTH;
      apply();
      save();
    }
    function getState() {
      return { width, collapsed };
    }
    function destroy() {
      resizerEl.removeEventListener("pointerdown", onPointerDown);
      resizerEl.removeEventListener("pointermove", onPointerMove);
      resizerEl.removeEventListener("pointerup", finishDrag);
      resizerEl.removeEventListener("pointercancel", finishDrag);
      resizerEl.removeEventListener("dblclick", onDblClick);
      resizerEl.removeEventListener("keydown", onKeyDown);
      toggleBtnEl.removeEventListener("click", onToggleClick);
      window.removeEventListener("resize", onWindowResize);
      if (dragging) {
        dragging = false;
        activePointerId = null;
        document.body.classList.remove("is-resizing-panel");
      }
    }
    return {
      setCollapsed,
      setWidth,
      reset,
      getState,
      destroy
    };
  }

  // src/ui/shell/unfiled-resizer.ts
  var STORAGE_KEY2 = "timeline-edit.ui.unfiledLayout";
  var DEFAULT_HEIGHT = 240;
  var MIN_HEIGHT = 140;
  var MAX_RATIO2 = 0.65;
  var COLLAPSE_THRESHOLD2 = 72;
  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY2);
      if (!raw) return { height: DEFAULT_HEIGHT, collapsed: true };
      const parsed = JSON.parse(raw);
      const height = parsed && typeof parsed.height === "number" && Number.isFinite(parsed.height) ? parsed.height : DEFAULT_HEIGHT;
      const collapsed = parsed && typeof parsed.collapsed === "boolean" ? parsed.collapsed : true;
      return { height, collapsed };
    } catch {
      return { height: DEFAULT_HEIGHT, collapsed: true };
    }
  }
  function saveState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY2, JSON.stringify(state));
    } catch {
    }
  }
  function createUnfiledResizer(centerEl, resizerEl, workbenchEl) {
    const initial = loadState();
    let height = initial.height;
    let collapsed = initial.collapsed;
    let dragging = false;
    let activePointerId = null;
    function maxHeight() {
      const h2 = centerEl.clientHeight || window.innerHeight;
      return Math.max(MIN_HEIGHT, Math.floor(h2 * MAX_RATIO2));
    }
    function clampHeight(val) {
      return Math.max(MIN_HEIGHT, Math.min(maxHeight(), Math.round(val)));
    }
    function apply() {
      height = clampHeight(height);
      centerEl.style.setProperty("--unfiled-h", `${height}px`);
      workbenchEl.classList.toggle("is-collapsed", collapsed);
      centerEl.classList.toggle("is-unfiled-collapsed", collapsed);
      resizerEl.setAttribute("aria-valuemin", String(MIN_HEIGHT));
      resizerEl.setAttribute("aria-valuemax", String(maxHeight()));
      resizerEl.setAttribute("aria-valuenow", String(collapsed ? 0 : height));
    }
    function save() {
      saveState({ height, collapsed });
    }
    function onPointerDown(ev) {
      if (ev.button !== 0) return;
      ev.preventDefault();
      dragging = true;
      activePointerId = ev.pointerId;
      document.body.classList.add("is-resizing-unfiled");
      try {
        resizerEl.setPointerCapture(ev.pointerId);
      } catch {
      }
    }
    function onPointerMove(ev) {
      if (!dragging || ev.pointerId !== activePointerId) return;
      const rawH = centerEl.getBoundingClientRect().bottom - ev.clientY;
      if (rawH < COLLAPSE_THRESHOLD2) {
        collapsed = true;
      } else {
        collapsed = false;
        height = clampHeight(rawH);
      }
      apply();
    }
    function onPointerEnd(ev) {
      if (!dragging || ev.pointerId !== activePointerId) return;
      dragging = false;
      activePointerId = null;
      document.body.classList.remove("is-resizing-unfiled");
      try {
        resizerEl.releasePointerCapture(ev.pointerId);
      } catch {
      }
      save();
    }
    function onDblClick() {
      collapsed = false;
      height = DEFAULT_HEIGHT;
      apply();
      save();
    }
    function onKeyDown(ev) {
      if (ev.key === "ArrowUp") {
        ev.preventDefault();
        collapsed = false;
        height = clampHeight(height + 24);
        apply();
        save();
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        height = clampHeight(height - 24);
        apply();
        save();
      } else if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        collapsed = !collapsed;
        apply();
        save();
      }
    }
    resizerEl.addEventListener("pointerdown", onPointerDown);
    resizerEl.addEventListener("pointermove", onPointerMove);
    resizerEl.addEventListener("pointerup", onPointerEnd);
    resizerEl.addEventListener("pointercancel", onPointerEnd);
    resizerEl.addEventListener("dblclick", onDblClick);
    resizerEl.addEventListener("keydown", onKeyDown);
    apply();
    return {
      setCollapsed(next) {
        if (collapsed === next) return;
        collapsed = next;
        apply();
        save();
      },
      setHeight(next) {
        height = clampHeight(next);
        collapsed = false;
        apply();
        save();
      },
      getState() {
        return { height, collapsed };
      },
      destroy() {
        resizerEl.removeEventListener("pointerdown", onPointerDown);
        resizerEl.removeEventListener("pointermove", onPointerMove);
        resizerEl.removeEventListener("pointerup", onPointerEnd);
        resizerEl.removeEventListener("pointercancel", onPointerEnd);
        resizerEl.removeEventListener("dblclick", onDblClick);
        resizerEl.removeEventListener("keydown", onKeyDown);
        document.body.classList.remove("is-resizing-unfiled");
      }
    };
  }

  // src/ui/unfiled/unfiled-workbench.ts
  function createUnfiledWorkbench(opts) {
    const { workbenchEl, canvasEl, store, assets, rename, resizer, hooks } = opts;
    let scope = "page";
    let knowledgeAdapter = null;
    let hoverExpandTimer = null;
    const nodeElMap = /* @__PURE__ */ new Map();
    const cardCtx = {
      store,
      assets,
      hooks,
      rename,
      nodeElMap,
      onScheduleConnectors: () => {
      }
    };
    let headerEl = null;
    let extraBarEl = null;
    let boardEl = null;
    let stageEl = null;
    let guidesEl = null;
    let scopePageBtn = null;
    let scopeGlobalBtn = null;
    let scopeKnowledgeBtn = null;
    let toggleBtn = null;
    function ensureScaffold() {
      if (headerEl && boardEl && stageEl && guidesEl) return;
      scopePageBtn = h(
        "button",
        {
          class: "seg-btn unfiled-scope-btn is-active",
          type: "button",
          dataset: { scope: "page" },
          onclick: () => setScope("page", true)
        },
        "当前页 (0)"
      );
      scopeGlobalBtn = h(
        "button",
        {
          class: "seg-btn unfiled-scope-btn",
          type: "button",
          dataset: { scope: "global" },
          onclick: () => setScope("global", true)
        },
        "项目全局 (0)"
      );
      scopeKnowledgeBtn = h(
        "button",
        {
          class: "seg-btn unfiled-scope-btn",
          type: "button",
          dataset: { scope: "knowledge" },
          hidden: true,
          onclick: () => setScope("knowledge", true)
        },
        "知识库 (0)"
      );
      toggleBtn = h(
        "button",
        {
          class: "btn btn-small unfiled-toggle-btn",
          type: "button",
          "data-action": "toggle-unfiled",
          onclick: () => {
            if (!resizer) return;
            resizer.setCollapsed(!resizer.getState().collapsed);
            syncToggleLabel();
          }
        },
        "展开"
      );
      headerEl = h("div", { class: "unfiled-header" }, [
        h("div", { class: "unfiled-header-left" }, [
          h("span", { class: "unfiled-label" }, "游离工作区"),
          h("span", { class: "seg unfiled-scope-seg", role: "tablist", "aria-label": "游离节点作用域" }, [
            scopePageBtn,
            scopeGlobalBtn,
            scopeKnowledgeBtn
          ])
        ]),
        h("div", { class: "unfiled-header-actions" }, [
          h(
            "button",
            {
              class: "btn btn-small btn-primary",
              type: "button",
              "data-action": "add-unfiled",
              title: "在当前游离工作区新建节点",
              onclick: () => {
                addNodeInActiveScope();
              }
            },
            "＋ 新建游离节点"
          ),
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              "data-action": "tidy-unfiled",
              title: "按实际卡片尺寸自动对齐整理排布",
              onclick: () => {
                autoTidyActiveScope();
              }
            },
            "自动整理"
          ),
          toggleBtn
        ])
      ]);
      extraBarEl = h("div", { class: "unfiled-extra-bar", hidden: true });
      guidesEl = svgEl("svg", { class: "unfiled-guides", "aria-hidden": "true" });
      stageEl = h("div", { class: "unfiled-stage" }, [guidesEl]);
      boardEl = h(
        "div",
        {
          class: "unfiled-board",
          onclick: (ev) => {
            if (ev.target instanceof Element && ev.target.closest(".node-card, button, a, input, textarea, select")) {
              return;
            }
            store.select(null);
          }
        },
        [stageEl]
      );
      clear(workbenchEl);
      workbenchEl.append(headerEl, extraBarEl, boardEl);
    }
    function syncToggleLabel() {
      if (!toggleBtn || !resizer) return;
      const collapsed = resizer.getState().collapsed;
      toggleBtn.textContent = collapsed ? "展开" : "收起";
      toggleBtn.setAttribute("aria-expanded", String(!collapsed));
    }
    function getActiveContainerId() {
      if (scope === "global") return GLOBAL_UNFILED_ID;
      return store.unfiledId(store.activePage().id);
    }
    function getScopeIdsAndPos() {
      if (scope === "global") {
        return {
          ids: store.content.globalUnfiled ?? [],
          posMap: store.content.globalUnfiledPos ?? {},
          containerId: GLOBAL_UNFILED_ID
        };
      }
      const page = store.activePage();
      return {
        ids: page.unfiled,
        posMap: page.unfiledPos ?? {},
        containerId: store.unfiledId(page.id)
      };
    }
    function renderGuides(guides) {
      if (!guidesEl || !stageEl) return;
      clear(guidesEl);
      if (guides.length === 0) return;
      const w = Math.max(stageEl.scrollWidth, stageEl.clientWidth, 1);
      const hPx = Math.max(stageEl.scrollHeight, stageEl.clientHeight, 1);
      guidesEl.setAttribute("viewBox", `0 0 ${w} ${hPx}`);
      guidesEl.style.width = `${w}px`;
      guidesEl.style.height = `${hPx}px`;
      for (const g of guides) {
        const attrs = g.orientation === "v" ? {
          x1: String(g.coord + 0.5),
          y1: String(Math.max(0, g.from)),
          x2: String(g.coord + 0.5),
          y2: String(Math.max(0, g.to)),
          class: `snap-guide snap-guide-${g.kind}`
        } : {
          x1: String(Math.max(0, g.from)),
          y1: String(g.coord + 0.5),
          x2: String(Math.max(0, g.to)),
          y2: String(g.coord + 0.5),
          class: `snap-guide snap-guide-${g.kind}`
        };
        guidesEl.appendChild(svgEl("line", attrs));
      }
    }
    function measurePeerBoxes(excludeId) {
      if (!stageEl) return [];
      const boxes = [];
      const items = stageEl.querySelectorAll(":scope > .unfiled-item");
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const id = el.dataset.unfiledNodeId || "";
        if (!id || id === excludeId) continue;
        const x = parseFloat(el.style.left) || el.offsetLeft || 0;
        const y = parseFloat(el.style.top) || el.offsetTop || 0;
        boxes.push({
          id,
          x,
          y,
          width: Math.max(el.offsetWidth, 120),
          height: Math.max(el.offsetHeight, 44)
        });
      }
      return boxes;
    }
    function syncStageSize() {
      if (!stageEl || !boardEl) return;
      let maxX = boardEl.clientWidth || 640;
      let maxY = Math.max(boardEl.clientHeight || 160, 140);
      const items = stageEl.querySelectorAll(":scope > .unfiled-item");
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const right = (parseFloat(el.style.left) || 0) + el.offsetWidth + 48;
        const bottom = (parseFloat(el.style.top) || 0) + el.offsetHeight + 48;
        if (right > maxX) maxX = right;
        if (bottom > maxY) maxY = bottom;
      }
      stageEl.style.width = `${Math.ceil(maxX)}px`;
      stageEl.style.height = `${Math.ceil(maxY)}px`;
      if (guidesEl) {
        guidesEl.setAttribute("viewBox", `0 0 ${Math.ceil(maxX)} ${Math.ceil(maxY)}`);
        guidesEl.style.width = `${Math.ceil(maxX)}px`;
        guidesEl.style.height = `${Math.ceil(maxY)}px`;
      }
    }
    function attachItemDrag(itemEl, nodeId, containerId) {
      let pointerId = null;
      let startX = 0;
      let startY = 0;
      let originLeft = 0;
      let originTop = 0;
      let moved = false;
      let lastPos = { x: 20, y: 20 };
      const onDown = (ev) => {
        if (ev.button !== 0 || ev.pointerType === "touch") return;
        if (ev.target instanceof Element && ev.target.closest("button, a, input, textarea, select, .rename-input, .thumb")) {
          return;
        }
        const rootCard = directCardOf2(itemEl.querySelector("li.node"));
        if (rootCard && !rootCard.contains(ev.target)) return;
        pointerId = ev.pointerId;
        startX = ev.clientX;
        startY = ev.clientY;
        originLeft = parseFloat(itemEl.style.left) || 20;
        originTop = parseFloat(itemEl.style.top) || 20;
        moved = false;
        lastPos = { x: originLeft, y: originTop };
        try {
          itemEl.setPointerCapture(ev.pointerId);
        } catch {
        }
      };
      const onMove = (ev) => {
        if (pointerId === null || ev.pointerId !== pointerId) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) {
          moved = true;
          itemEl.classList.add("is-dragging-freeform");
        }
        const canvasRect = canvasEl.getBoundingClientRect();
        const insideCanvas = ev.clientX >= canvasRect.left && ev.clientX <= canvasRect.right && ev.clientY >= canvasRect.top && ev.clientY <= canvasRect.bottom;
        canvasEl.classList.toggle("is-drop-from-unfiled", insideCanvas);
        const peers = measurePeerBoxes(nodeId);
        const snap = computeFreeformSnap(
          {
            x: originLeft + dx,
            y: originTop + dy,
            width: Math.max(itemEl.offsetWidth, 120),
            height: Math.max(itemEl.offsetHeight, 44)
          },
          peers,
          { disableSnap: ev.altKey }
        );
        lastPos = { x: snap.x, y: snap.y };
        itemEl.style.left = `${snap.x}px`;
        itemEl.style.top = `${snap.y}px`;
        renderGuides(insideCanvas ? [] : snap.guides);
        syncStageSize();
      };
      const onUp = (ev) => {
        if (pointerId === null || ev.pointerId !== pointerId) return;
        const wasMoved = moved;
        pointerId = null;
        moved = false;
        itemEl.classList.remove("is-dragging-freeform");
        canvasEl.classList.remove("is-drop-from-unfiled");
        renderGuides([]);
        try {
          itemEl.releasePointerCapture(ev.pointerId);
        } catch {
        }
        if (!wasMoved) return;
        const canvasRect = canvasEl.getBoundingClientRect();
        const droppedOnCanvas = ev.clientX >= canvasRect.left && ev.clientX <= canvasRect.right && ev.clientY >= canvasRect.top && ev.clientY <= canvasRect.bottom;
        if (droppedOnCanvas && opts.onCrossDropToCanvas) {
          const accepted = opts.onCrossDropToCanvas(nodeId, ev.clientX, ev.clientY);
          if (accepted) return;
        }
        if (lastPos.x !== originLeft || lastPos.y !== originTop) {
          store.setUnfiledPositions(containerId, { [nodeId]: lastPos });
        }
      };
      itemEl.addEventListener("pointerdown", onDown);
      itemEl.addEventListener("pointermove", onMove);
      itemEl.addEventListener("pointerup", onUp);
      itemEl.addEventListener("pointercancel", onUp);
    }
    function render() {
      ensureScaffold();
      if (!stageEl || !guidesEl || !extraBarEl) return;
      const pageCount = store.activePage().unfiled.length;
      const globalCount = (store.content.globalUnfiled ?? []).length;
      if (scopePageBtn) {
        scopePageBtn.textContent = `当前页 (${pageCount})`;
        scopePageBtn.classList.toggle("is-active", scope === "page");
      }
      if (scopeGlobalBtn) {
        scopeGlobalBtn.textContent = `项目全局 (${globalCount})`;
        scopeGlobalBtn.classList.toggle("is-active", scope === "global");
      }
      if (scopeKnowledgeBtn) {
        if (knowledgeAdapter) {
          scopeKnowledgeBtn.hidden = false;
          scopeKnowledgeBtn.textContent = `知识库 (${knowledgeAdapter.getCount()})`;
          scopeKnowledgeBtn.classList.toggle("is-active", scope === "knowledge");
        } else {
          scopeKnowledgeBtn.hidden = true;
        }
      }
      workbenchEl.dataset.scope = scope;
      syncToggleLabel();
      nodeElMap.clear();
      clear(stageEl);
      stageEl.appendChild(guidesEl);
      renderGuides([]);
      if (scope === "knowledge" && knowledgeAdapter) {
        const extra = knowledgeAdapter.renderToolbarExtra();
        clear(extraBarEl);
        if (extra) {
          extraBarEl.hidden = false;
          extraBarEl.appendChild(extra);
        } else {
          extraBarEl.hidden = true;
        }
        knowledgeAdapter.renderBoard(stageEl, guidesEl, () => {
          opts.onSelectionSync?.();
        });
        syncStageSize();
        return;
      }
      extraBarEl.hidden = true;
      clear(extraBarEl);
      const { ids, posMap, containerId } = getScopeIdsAndPos();
      if (ids.length === 0) {
        stageEl.appendChild(
          h(
            "div",
            { class: "unfiled-empty" },
            scope === "global" ? "项目全局游离区为空：点「＋ 新建游离节点」暂存跨页灵感，或把画布上的节点拖到这里中转。" : "当前页游离区为空：点「＋ 新建游离节点」自由记录，拖动卡片时会自动出现智能对齐线。"
          )
        );
        syncStageSize();
        return;
      }
      const placedBoxes = [];
      const boardW = boardEl?.clientWidth || 860;
      ids.forEach((nid, index) => {
        const savedPos = hasOwn(posMap, nid) ? posMap[nid] : void 0;
        const pos = savedPos ?? findNextFreeSlot(placedBoxes, 190, 78, boardW, 20, 20);
        placedBoxes.push({ id: nid, x: pos.x, y: pos.y, width: 190, height: 78 });
        const listEl = h(
          "ol",
          { class: "unfiled-item-list" },
          [renderNodeItem(cardCtx, nid, 0, branchColor(index, store.viewState.theme), true)]
        );
        const itemEl = h(
          "div",
          {
            class: "unfiled-item",
            dataset: {
              unfiledNodeId: nid,
              containerId
            },
            style: {
              left: `${pos.x}px`,
              top: `${pos.y}px`
            }
          },
          [listEl]
        );
        attachItemDrag(itemEl, nid, containerId);
        stageEl.appendChild(itemEl);
      });
      syncStageSize();
      syncSelectionClasses();
    }
    function patchNode(nodeId) {
      const li = nodeElMap.get(nodeId);
      if (!li || !li.isConnected) return false;
      patchNodeCard(cardCtx, nodeId);
      syncStageSize();
      return true;
    }
    function syncSelectionClasses() {
      const sel = store.selection;
      for (const [id, li] of nodeElMap) {
        const card = directCardOf2(li);
        if (!card) continue;
        const selected = sel.nodeIds.includes(id);
        const isPrimary = sel.nodeId === id;
        card.classList.toggle("is-selected", selected);
        card.classList.toggle("is-primary", isPrimary);
        card.setAttribute("aria-selected", selected ? "true" : "false");
      }
    }
    function setScope(next, expand = false) {
      if (next === "knowledge" && !knowledgeAdapter) return;
      scope = next;
      if (expand && resizer) {
        resizer.setCollapsed(false);
      }
      render();
    }
    function revealNode(nodeId) {
      const page = store.activePage();
      if (page.unfiled.includes(nodeId)) {
        scope = "page";
      } else if ((store.content.globalUnfiled ?? []).includes(nodeId)) {
        scope = "global";
      } else {
        const loc = store.locate(nodeId);
        if (loc && loc.globalUnfiled) {
          scope = "global";
        } else if (loc && loc.unfiled) {
          scope = "page";
        } else {
          return false;
        }
      }
      if (resizer) resizer.setCollapsed(false);
      render();
      const item = stageEl?.querySelector(`.unfiled-item[data-unfiled-node-id="${nodeId}"]`);
      if (item) {
        item.scrollIntoView({ block: "nearest", inline: "nearest" });
        return true;
      }
      return false;
    }
    function addNodeInActiveScope() {
      if (resizer) resizer.setCollapsed(false);
      if (scope === "knowledge" && knowledgeAdapter) {
        const id2 = knowledgeAdapter.addNode();
        render();
        return id2;
      }
      const existing = measurePeerBoxes();
      const pos = findNextFreeSlot(existing, 190, 78, boardEl?.clientWidth || 860, 20, 20);
      const id = scope === "global" ? store.addGlobalUnfiled(pos) : store.addUnfiled(store.activePage().id, pos);
      render();
      return id;
    }
    function autoTidyActiveScope() {
      if (resizer) resizer.setCollapsed(false);
      const width = boardEl?.clientWidth || 860;
      if (scope === "knowledge" && knowledgeAdapter) {
        knowledgeAdapter.autoTidy(width);
        render();
        return;
      }
      const { ids, containerId } = getScopeIdsAndPos();
      if (ids.length === 0 || !stageEl) return;
      const cards = ids.map((id) => {
        const el = stageEl.querySelector(`.unfiled-item[data-unfiled-node-id="${id}"]`);
        return {
          id,
          width: el ? Math.max(el.offsetWidth, 140) : 190,
          height: el ? Math.max(el.offsetHeight, 56) : 78
        };
      });
      const positions = computeAutoTidyPositions(cards, width, 20, 20);
      store.setUnfiledPositions(containerId, positions);
    }
    function setDropHover(active, _clientX, _clientY) {
      workbenchEl.classList.toggle("is-drop-target", active);
      if (active && resizer?.getState().collapsed) {
        if (!hoverExpandTimer) {
          hoverExpandTimer = setTimeout(() => {
            hoverExpandTimer = null;
            resizer.setCollapsed(false);
            render();
          }, 300);
        }
      } else if (!active && hoverExpandTimer) {
        clearTimeout(hoverExpandTimer);
        hoverExpandTimer = null;
      }
    }
    function clearDropHighlight() {
      setDropHover(false);
      renderGuides([]);
    }
    function acceptProjectDrop(nodeIds, clientX, clientY) {
      const wbRect = workbenchEl.getBoundingClientRect();
      if (clientY < wbRect.top || clientY > wbRect.bottom || clientX < wbRect.left || clientX > wbRect.right) {
        return false;
      }
      if (resizer?.getState().collapsed) {
        resizer.setCollapsed(false);
      }
      const boardRect = boardEl?.getBoundingClientRect() ?? wbRect;
      const rawX = Math.max(16, Math.round(clientX - boardRect.left + (boardEl?.scrollLeft ?? 0) - 80));
      const rawY = Math.max(16, Math.round(clientY - boardRect.top + (boardEl?.scrollTop ?? 0) - 24));
      const dropPos = { x: rawX, y: rawY };
      if (scope === "knowledge" && knowledgeAdapter?.onDropFromProject) {
        knowledgeAdapter.onDropFromProject(nodeIds, dropPos);
        render();
        return true;
      }
      const containerId = getActiveContainerId();
      const ok = store.moveNodes(nodeIds, containerId, Number.MAX_SAFE_INTEGER, dropPos);
      if (ok) render();
      return ok;
    }
    ensureScaffold();
    function destroy() {
      if (hoverExpandTimer) {
        clearTimeout(hoverExpandTimer);
        hoverExpandTimer = null;
      }
      nodeElMap.clear();
    }
    return {
      render,
      patchNode,
      syncSelectionClasses,
      setScope,
      getScope: () => scope,
      getActiveContainerId,
      revealNode,
      addNodeInActiveScope,
      autoTidyActiveScope,
      setKnowledgeAdapter: (adapter) => {
        knowledgeAdapter = adapter;
        render();
      },
      acceptProjectDrop,
      clearDropHighlight,
      setDropHover,
      destroy
    };
  }

  // src/ui/controller/app-controller.ts
  function defaultShortcutsProvider() {
    return defaultShortcutBindings();
  }
  function bindClick(id, handler) {
    const el = document.getElementById(id);
    if (!el) return () => {
    };
    el.addEventListener("click", handler);
    return () => {
      el.removeEventListener("click", handler);
    };
  }
  function createAppController() {
    const canvasEl = document.getElementById("canvas");
    const panelEl = document.getElementById("panel");
    const tabsEl = document.getElementById("page-tabs");
    const toastEl = document.getElementById("toast");
    const printPreviewEl = document.getElementById("print-preview");
    const workspaceEl = document.getElementById("workspace");
    const workspaceCenterEl = document.getElementById("workspace-center");
    const unfiledResizerEl = document.getElementById("unfiled-resizer");
    const unfiledWorkbenchEl = document.getElementById("unfiled-workbench");
    const resizerEl = document.getElementById("panel-resizer");
    const panelToggleBtn = document.getElementById("btn-panel-toggle");
    if (!canvasEl || !panelEl || !tabsEl || !toastEl) {
      throw new Error("缺少必需的界面容器元素（#canvas / #panel / #page-tabs / #toast）");
    }
    const store = createStore();
    const assets = createAssetRuntime();
    const toast = createToast(toastEl);
    const dialog = createDialog();
    const menu = createContextMenu();
    const features = {};
    const getShortcuts = () => features.getShortcuts ? features.getShortcuts() : defaultShortcutsProvider();
    const getFileName = () => features.getFileName ? features.getFileName() : "";
    const getDraftSavedHint = () => features.getDraftSavedHint ? features.getDraftSavedHint() : "";
    const getAutoSaveEnabled = () => features.getAutoSaveEnabled ? features.getAutoSaveEnabled() : true;
    const getHasAutoDraft = () => features.getHasAutoDraft ? features.getHasAutoDraft() : false;
    const isPrintOpen = () => {
      if (features.isPrintOpen) return features.isPrintOpen();
      return Boolean(printPreviewEl && !printPreviewEl.hidden);
    };
    const closePrint = () => {
      if (features.closePrint) {
        features.closePrint();
        return;
      }
      if (printPreviewEl) {
        printPreviewEl.hidden = true;
        document.body.classList.remove("is-printing");
      }
    };
    const printNow = () => {
      if (features.printNow) {
        features.printNow();
        return;
      }
      window.print();
    };
    function showPendingFeature(label) {
      toast.show(`「${label}」将在第 4 阶段接入`, { kind: "info" });
    }
    let lastInfo = {
      label: "",
      origin: "init",
      nodeId: null,
      field: null,
      transient: true,
      canUndo: store.canUndo(),
      canRedo: store.canRedo(),
      dirty: store.isDirty(),
      undoLabel: "",
      redoLabel: ""
    };
    let canvasView;
    let tabs;
    let topbarStatus;
    let topbarPopovers;
    let panelResizer = null;
    let unfiledResizer = null;
    let unfiledWorkbench = null;
    let searchModal;
    let focusKeeper;
    let panel;
    let contextMenus;
    let keyboardPaste;
    function focusPanelTitle() {
      const input = panelEl.querySelector('[data-field="title"]') ?? panelEl.querySelector(".field .input");
      if (input) {
        input.focus();
        input.select();
      }
    }
    function writeNodeClipMarker(ids) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(encodeNodeClipMarker(ids)).catch(() => {
        });
      }
    }
    function doUndo() {
      const label = store.undo();
      if (label) toast.show(`已撤销「${label}」`);
    }
    function doRedo() {
      const label = store.redo();
      if (label) toast.show(`已重做「${label}」`);
    }
    function countSubtreeNodes(ids) {
      const seen = /* @__PURE__ */ new Set();
      for (const id of ids) {
        for (const sid of store.subtreeIds(id)) {
          seen.add(sid);
        }
      }
      return seen.size;
    }
    function countPageNodes(pageId) {
      const page = store.findPage(pageId);
      if (!page) return 0;
      const roots = [];
      for (const axis of page.axes) {
        roots.push(...axis.nodes);
      }
      roots.push(...page.unfiled);
      return countSubtreeNodes(roots);
    }
    let activeDeleteUndoRev = null;
    function performDeleteNodes(tops) {
      const removed = store.deleteNodes(tops);
      if (removed <= 0) return;
      const expectedRev = store.rev;
      activeDeleteUndoRev = expectedRev;
      toast.show(`已删除 ${removed} 个节点`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "撤销",
          onClick: () => {
            if (store.rev !== expectedRev) return;
            activeDeleteUndoRev = null;
            doUndo();
          }
        }
      });
    }
    function deleteNodesWithConfirm(ids) {
      const targetIds = ids && ids.length > 0 ? ids : store.selectedIds();
      const tops = store.topmost(targetIds);
      if (tops.length === 0) return;
      const count = countSubtreeNodes(tops);
      if (count > CONFIRM_DELETE_OVER) {
        void dialog.confirm({
          title: `删除 ${count} 个节点`,
          message: `要删除 ${count} 个节点吗？按 Ctrl+Z 可以撤销。`,
          okLabel: "删除",
          danger: true
        }).then((ok) => {
          if (!ok) return;
          const liveTops = store.topmost(tops.filter((id) => Boolean(store.findNode(id))));
          performDeleteNodes(liveTops);
        });
        return;
      }
      performDeleteNodes(tops);
    }
    function deleteAxisWithConfirm(axisId) {
      const found = store.findAxis(axisId);
      if (!found) return;
      if (found.page.axes.length <= 1) {
        toast.show("每一页至少保留一条时间轴", { kind: "warn" });
        return;
      }
      const count = countSubtreeNodes(found.axis.nodes);
      const title = found.axis.title || "未命名时间轴";
      const message = count ? `删除时间轴「${title}」及其 ${count} 个节点？按 Ctrl+Z 可以撤销。` : `删除时间轴「${title}」？按 Ctrl+Z 可以撤销。`;
      void dialog.confirm({
        title: "删除时间轴",
        message,
        okLabel: "删除",
        danger: true
      }).then((ok) => {
        if (!ok) return;
        if (store.deleteAxis(axisId)) {
          toast.show(`已删除时间轴「${title}」`, {
            duration: UNDO_TOAST_MS,
            action: { label: "撤销", onClick: doUndo }
          });
        }
      });
    }
    function deletePageWithConfirm(pageId) {
      const page = store.findPage(pageId);
      if (!page || store.project.pages.length <= 1) return;
      const count = countPageNodes(pageId);
      const title = page.title || "未命名页面";
      const message = count ? `删除页面「${title}」及其 ${count} 个节点？按 Ctrl+Z 可以撤销。` : `删除页面「${title}」？按 Ctrl+Z 可以撤销。`;
      void dialog.confirm({
        title: "删除页面",
        message,
        okLabel: "删除",
        danger: true
      }).then((ok) => {
        if (!ok) return;
        if (store.deletePage(pageId)) {
          toast.show(`已删除页面「${title}」`, {
            duration: UNDO_TOAST_MS,
            action: { label: "撤销", onClick: doUndo }
          });
        }
      });
    }
    function confirmDiscard(what) {
      if (!store.isDirty()) return Promise.resolve(true);
      return dialog.confirm({
        title: "放弃未保存的修改？",
        message: `当前项目有尚未保存的修改，${what}会丢失这些修改。`,
        okLabel: "放弃修改",
        cancelLabel: "返回",
        danger: true
      });
    }
    async function newProject() {
      const ok = await confirmDiscard("新建项目");
      if (!ok) return;
      assets.clear();
      store.reset();
      await features.onProjectReset?.();
      toast.show("已新建空白项目");
    }
    function copyNodesAction(ids) {
      const targets = ids && ids.length > 0 ? ids : store.selectedIds();
      if (targets.length === 0) {
        toast.show("先选中要复制的节点");
        return;
      }
      const tops = store.copyNodes(targets);
      if (tops.length === 0) return;
      writeNodeClipMarker(tops);
      toast.show(`已复制 ${tops.length} 个节点`);
    }
    function cutNodesAction(ids) {
      const targets = ids && ids.length > 0 ? ids : store.selectedIds();
      if (targets.length === 0) {
        toast.show("先选中要剪切的节点");
        return;
      }
      const tops = store.cutNodes(targets);
      if (tops.length === 0) return;
      toast.show(`已剪切 ${tops.length} 个节点，按 Ctrl+Z 可撤销`);
    }
    function duplicateNodesAction(ids) {
      const targets = ids && ids.length > 0 ? ids : store.selectedIds();
      if (targets.length === 0) {
        toast.show("先选中要复制的节点");
        return;
      }
      const made = store.duplicateNodes(targets);
      if (made.length === 0) return;
      toast.show(`已原地复制 ${made.length} 个节点`);
    }
    function pasteAtAction(target) {
      if (!store.clipboard) {
        toast.show("剪贴板是空的");
        return;
      }
      const result = store.paste(target);
      if (!result) {
        toast.show("没有可以粘贴的位置", { kind: "warn" });
        return;
      }
      let message = `已粘贴 ${result.roots.length} 个节点`;
      if (result.missingAssets.length > 0) {
        message += `；其中 ${result.missingAssets.length} 个素材的记录一并带入`;
      }
      toast.show(message);
    }
    function addAfter(nodeId) {
      const id = store.addSibling(nodeId);
      if (id) focusPanelTitle();
    }
    function addBefore(nodeId) {
      const id = store.addSiblingBefore(nodeId);
      if (id) focusPanelTitle();
    }
    function addChild(nodeId) {
      const id = store.addChild(nodeId);
      if (id) focusPanelTitle();
    }
    function focusAxisTitle(axisId) {
      store.select(null, axisId);
      const input = panelEl.querySelector('[data-field="axis-title"]') ?? panelEl.querySelector(".field .input");
      if (input) {
        input.focus();
        input.select();
      }
    }
    contextMenus = createContextMenus({
      store,
      menu,
      toast,
      addAfter,
      addBefore,
      addChild,
      copyNodes: copyNodesAction,
      cutNodes: cutNodesAction,
      duplicateNodes: duplicateNodesAction,
      pasteAt: pasteAtAction,
      deleteNodes: deleteNodesWithConfirm,
      deleteAxis: deleteAxisWithConfirm,
      deletePage: deletePageWithConfirm,
      requestImportMedia: (nodeId, acceptKind) => {
        if (features.requestImportMedia) {
          features.requestImportMedia(nodeId, acceptKind);
        } else {
          showPendingFeature("导入媒体素材");
        }
      },
      renameAxis: (axisId) => canvasView.rename.startAxisRename(axisId),
      renamePage: (pageId) => tabs.startRename(pageId)
    });
    const hooks = {
      onDeleteNodes: deleteNodesWithConfirm,
      onDeleteAxis: deleteAxisWithConfirm,
      onDeletePage: deletePageWithConfirm,
      onFollowLink: (link2, fromNodeId) => followLink(store, dialog, toast, canvasView, link2, fromNodeId),
      onOpenMediaPreview: (assetId, nodeId) => {
        if (features.openMediaPreview) {
          features.openMediaPreview(assetId, nodeId);
        } else {
          showPendingFeature("媒体预览");
        }
      },
      onRequestImportMedia: (nodeId, acceptKind) => {
        if (features.requestImportMedia) {
          features.requestImportMedia(nodeId, acceptKind);
        } else {
          showPendingFeature("导入媒体素材");
        }
      },
      onRequestRelinkAssets: (assetId) => {
        if (features.relinkMissingAssets) {
          features.relinkMissingAssets(assetId);
        } else {
          showPendingFeature("重新关联缺失素材");
        }
      },
      onRequestEmbedPathAssets: (assetIds) => {
        if (features.embedPathAssetsFlow) {
          features.embedPathAssetsFlow(assetIds);
        } else {
          showPendingFeature("嵌入路径素材");
        }
      },
      onOpenNodeContextMenu: (ev, nodeId) => contextMenus.openNodeContextMenu(ev, nodeId),
      onOpenAxisContextMenu: (ev, axisId) => contextMenus.openAxisContextMenu(ev, axisId),
      onOpenPageTabContextMenu: (ev, pageId) => contextMenus.openPageTabContextMenu(ev, pageId),
      onOpenCanvasContextMenu: (ev) => contextMenus.openCanvasContextMenu(ev),
      onCopyNodes: copyNodesAction,
      onCutNodes: cutNodesAction,
      onDuplicateNodes: duplicateNodesAction,
      onPasteAt: pasteAtAction,
      onRenameAxis: (axisId) => canvasView.rename.startAxisRename(axisId),
      onRenamePage: (pageId) => tabs.startRename(pageId),
      getFileName
    };
    tabs = createPageTabs(tabsEl, store, hooks);
    topbarStatus = createTopbarAndStatus({
      store,
      assets,
      getFileName,
      getDraftSavedHint,
      getAutoSaveEnabled,
      getHasAutoDraft,
      getShortcuts,
      getZoomPercent: () => Math.round(canvasView ? canvasView.zoom.get() * 100 : 100)
    });
    topbarPopovers = createTopbarPopovers({
      store,
      dialog,
      menu,
      toast,
      onGotoAxis: (axisId) => gotoAxis(store, canvasView, axisId)
    });
    panelResizer = workspaceEl && resizerEl && panelToggleBtn ? createPanelResizer(workspaceEl, resizerEl, panelToggleBtn, panelEl) : null;
    unfiledResizer = workspaceCenterEl && unfiledResizerEl && unfiledWorkbenchEl ? createUnfiledResizer(workspaceCenterEl, unfiledResizerEl, unfiledWorkbenchEl) : null;
    searchModal = createSearchModal(store, (nodeId) => {
      if (!gotoNode(store, canvasView, nodeId)) {
        store.select(nodeId);
      }
      unfiledWorkbench?.revealNode(nodeId);
    });
    canvasView = createCanvasView({
      canvasEl,
      panelEl,
      store,
      assets,
      hooks,
      externalDnd: {
        onExternalDragOver: (clientX, clientY) => {
          if (!unfiledWorkbenchEl || !unfiledWorkbench) return false;
          const rect = unfiledWorkbenchEl.getBoundingClientRect();
          const over = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
          unfiledWorkbench.setDropHover(over, clientX, clientY);
          return over;
        },
        onExternalDrop: (nodeIds, clientX, clientY) => {
          if (!unfiledWorkbench) return false;
          return unfiledWorkbench.acceptProjectDrop(nodeIds, clientX, clientY);
        },
        onExternalDragEnd: () => {
          unfiledWorkbench?.clearDropHighlight();
        }
      },
      onZoomChange: () => {
        topbarStatus.render(lastInfo);
      }
    });
    unfiledWorkbench = unfiledWorkbenchEl ? createUnfiledWorkbench({
      workbenchEl: unfiledWorkbenchEl,
      canvasEl,
      store,
      assets,
      rename: canvasView.rename,
      resizer: unfiledResizer,
      hooks,
      onCrossDropToCanvas: (nodeId, clientX, clientY) => {
        const hit = document.elementFromPoint(clientX, clientY);
        const targetNodeEl = hit instanceof Element ? hit.closest("li.node[data-node-id]") : null;
        if (targetNodeEl && canvasEl.contains(targetNodeEl)) {
          const targetId = targetNodeEl.dataset.nodeId;
          if (targetId && targetId !== nodeId) {
            const loc = store.locate(targetId);
            if (loc) {
              const containerId = loc.parentId || loc.axisId;
              if (containerId) {
                return store.moveNode(nodeId, containerId, loc.index + 1);
              }
            }
          }
        }
        const axisEl = hit instanceof Element ? hit.closest(".axis[data-axis-id]") : null;
        const axisId = axisEl?.dataset.axisId || store.activePage().axes[0]?.id;
        if (!axisId) return false;
        const list2 = store.containerList(axisId);
        return store.moveNode(nodeId, axisId, list2 ? list2.length : 0);
      }
    }) : null;
    focusKeeper = createFocusKeeper(panelEl, canvasEl, store);
    panel = createPropertyPanel({
      panelEl,
      store,
      assets,
      hooks,
      onFieldEdited: () => {
        focusKeeper.syncTypingHint();
      }
    });
    const detachNavBus = attachNavigationBus(canvasEl, canvasView);
    function render(info) {
      const nextInfo = info ?? lastInfo;
      const committedCanvas = canvasView.rename.commitActive();
      const committedTab = tabs.commitRename();
      if (committedCanvas || committedTab) return;
      lastInfo = nextInfo;
      if (nextInfo.origin === "panel" && nextInfo.nodeId && nextInfo.field !== "color") {
        const patched = canvasView.patchNode(nextInfo.nodeId);
        const patchedUnfiled = unfiledWorkbench?.patchNode(nextInfo.nodeId) ?? false;
        if (!patched && !patchedUnfiled) {
          canvasView.renderFull();
          unfiledWorkbench?.render();
        }
        topbarStatus.render(nextInfo);
        focusKeeper.syncTypingHint();
        if (topbarPopovers.isOpen) {
          topbarPopovers.refreshFavorites();
        }
        return;
      }
      if (nextInfo.origin === "select") {
        canvasView.syncSelectionClasses();
        unfiledWorkbench?.syncSelectionClasses();
        topbarStatus.render(nextInfo);
        const snap = focusKeeper.capture();
        panel.render();
        focusKeeper.restore(snap);
        focusKeeper.syncTypingHint();
        if (topbarPopovers.isOpen) {
          topbarPopovers.refreshFavorites();
        }
        return;
      }
      canvasView.renderFull();
      unfiledWorkbench?.render();
      tabs.render();
      topbarStatus.render(nextInfo);
      if (nextInfo.origin !== "panel" || nextInfo.field === "color") {
        const snap = focusKeeper.capture();
        panel.render();
        focusKeeper.restore(snap);
      }
      focusKeeper.syncTypingHint();
      if (topbarPopovers.isOpen) {
        topbarPopovers.refreshFavorites();
      }
    }
    keyboardPaste = attachKeyboardAndPaste({
      canvasEl,
      store,
      canvasView,
      dialog,
      toast,
      menu,
      searchModal,
      getShortcuts,
      isOverlayOpen: () => Boolean(features.isOverlayOpen?.()),
      isPrintOpen,
      closePrint,
      printNow,
      onAction: {
        newProject: () => void newProject(),
        openProject: () => {
          if (features.openProject) void features.openProject();
          else showPendingFeature("打开项目");
        },
        saveProject: () => {
          if (features.saveProject) void features.saveProject();
          else showPendingFeature("保存项目");
        },
        saveProjectAs: () => {
          if (features.saveProjectAs) void features.saveProjectAs();
          else showPendingFeature("另存为");
        },
        openDrafts: () => {
          if (features.openDrafts) void features.openDrafts();
          else showPendingFeature("草稿列表");
        },
        openPrint: () => {
          if (features.openPrintPreview) void features.openPrintPreview();
          else showPendingFeature("打印视图");
        },
        openHelp: () => {
          if (features.openHelp) void features.openHelp();
          else showPendingFeature("帮助");
        },
        focusSelection: () => {
          focusSelection(store, canvasView, toast);
        },
        gotoFavoriteByIndex: (idx) => {
          const favIds = store.favoriteAxisIds();
          const targetId = favIds[idx];
          if (!targetId) {
            toast.show(
              favIds.length === 0 ? "还没有收藏的时间轴，点击时间轴标题旁的 ☆ 即可收藏" : `当前共收藏 ${favIds.length} 条时间轴（未设置 Alt+${idx + 1}）`
            );
            return;
          }
          const found = store.findAxis(targetId);
          if (!found) return;
          topbarPopovers.close();
          gotoAxis(store, canvasView, targetId);
          toast.show(`已定位到收藏时间轴「${found.axis.title || "未命名时间轴"}」`);
        },
        undo: doUndo,
        redo: doRedo,
        copy: () => copyNodesAction(),
        cut: () => cutNodesAction(),
        duplicate: () => duplicateNodesAction(),
        addAfter,
        addChild,
        removeSelected: () => deleteNodesWithConfirm(),
        importMediaFiles: (nodeId, files) => features.importMediaFiles ? features.importMediaFiles(nodeId, files) : void 0,
        hasMediaImporter: () => Boolean(features.importMediaFiles)
      }
    });
    const handleSaveClick = () => {
      if (features.saveProject) void features.saveProject();
      else showPendingFeature("保存项目");
    };
    const unbinders = [
      bindClick("btn-new", () => void newProject()),
      bindClick("btn-open", () => {
        if (features.openProject) void features.openProject();
        else showPendingFeature("打开项目");
      }),
      bindClick("btn-save", handleSaveClick),
      bindClick("btn-file-save", handleSaveClick),
      bindClick("btn-save-as", () => {
        if (features.saveProjectAs) void features.saveProjectAs();
        else showPendingFeature("另存为");
      }),
      bindClick("btn-drafts", () => {
        if (features.openDrafts) void features.openDrafts();
        else showPendingFeature("草稿列表");
      }),
      bindClick("btn-markdown", () => {
        if (features.openMarkdown) void features.openMarkdown();
        else showPendingFeature("Markdown 导入/导出");
      }),
      bindClick("btn-undo", doUndo),
      bindClick("btn-redo", doRedo),
      bindClick("btn-search", () => searchModal.toggle()),
      bindClick("btn-vertical", () => {
        store.setView("vertical");
      }),
      bindClick("btn-horizontal", () => {
        store.setView("horizontal");
      }),
      bindClick("btn-fishbone", () => {
        store.setView("fishbone");
      }),
      bindClick("btn-zoom-out", () => {
        canvasView.zoom.zoomOut();
      }),
      bindClick("btn-zoom-reset", () => {
        canvasView.zoom.reset();
      }),
      bindClick("btn-zoom-in", () => {
        canvasView.zoom.zoomIn();
      }),
      bindClick("btn-zoom-fit", () => {
        canvasView.zoom.fit();
      }),
      bindClick("btn-help", () => {
        if (features.openHelp) void features.openHelp();
        else showPendingFeature("帮助");
      }),
      bindClick("btn-settings", () => {
        if (features.openSettings) void features.openSettings();
        else showPendingFeature("设置");
      }),
      bindClick("btn-print", () => {
        if (features.openPrintPreview) void features.openPrintPreview();
        else showPendingFeature("打印视图");
      })
    ];
    const selConnector = document.getElementById("sel-connector");
    if (selConnector) {
      const onConnectorChange = () => {
        store.setConnector(connectorStyle(selConnector.value));
      };
      selConnector.addEventListener("change", onConnectorChange);
      unbinders.push(() => selConnector.removeEventListener("change", onConnectorChange));
    }
    document.querySelectorAll("[data-connector-opt]").forEach((btn) => {
      const onConnectorOptClick = () => {
        const opt = btn.dataset.connectorOpt;
        if (opt) {
          store.setConnector(connectorStyle(opt));
        }
      };
      btn.addEventListener("click", onConnectorOptClick);
      unbinders.push(() => btn.removeEventListener("click", onConnectorOptClick));
    });
    const onPanelKeyDown = (ev) => {
      if (ev.key !== "Enter" || ev.isComposing || ev.defaultPrevented || !(ev.target instanceof HTMLInputElement)) {
        return;
      }
      ev.preventDefault();
      ev.target.blur();
    };
    panelEl.addEventListener("keydown", onPanelKeyDown);
    const onBeforeUnload = (ev) => {
      features.onBeforeUnloadFlush?.();
      if (!store.isDirty()) return;
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    const unsubscribeStore = store.subscribe((info) => {
      if (!info.transient && activeDeleteUndoRev !== null && store.rev !== activeDeleteUndoRev) {
        activeDeleteUndoRev = null;
        toast.hide();
      }
      render(info);
    });
    topbarStatus.syncShortcutTitles();
    render(lastInfo);
    const actions = {
      refresh: () => {
        const canUndo = store.canUndo();
        const canRedo = store.canRedo();
        render({
          ...lastInfo,
          origin: "io",
          nodeId: null,
          field: null,
          canUndo,
          canRedo,
          dirty: store.isDirty(),
          undoLabel: canUndo ? lastInfo.undoLabel : "",
          redoLabel: canRedo ? lastInfo.redoLabel : ""
        });
      },
      undo: doUndo,
      redo: doRedo,
      newProject,
      open: () => {
        if (features.openProject) void features.openProject();
        else showPendingFeature("打开项目");
      },
      save: () => {
        if (features.saveProject) void features.saveProject();
        else showPendingFeature("保存项目");
      },
      saveAs: () => {
        if (features.saveProjectAs) void features.saveProjectAs();
        else showPendingFeature("另存为");
      },
      openDrafts: () => {
        if (features.openDrafts) void features.openDrafts();
        else showPendingFeature("草稿列表");
      },
      openMarkdown: () => {
        if (features.openMarkdown) void features.openMarkdown();
        else showPendingFeature("Markdown 导入/导出");
      },
      openPrint: () => {
        if (features.openPrintPreview) void features.openPrintPreview();
        else showPendingFeature("打印视图");
      },
      openSettings: () => {
        if (features.openSettings) void features.openSettings();
        else showPendingFeature("设置");
      },
      openHelp: () => {
        if (features.openHelp) void features.openHelp();
        else showPendingFeature("帮助");
      },
      addAfter,
      addBefore,
      addChild,
      remove: deleteNodesWithConfirm,
      deleteAxis: deleteAxisWithConfirm,
      deletePage: deletePageWithConfirm,
      moveSelected: (delta) => keyboardPaste.moveSelectedByKeyboard(delta),
      navigate: (key) => keyboardPaste.navigateCanvas(key),
      copy: copyNodesAction,
      cut: cutNodesAction,
      duplicate: duplicateNodesAction,
      paste: pasteAtAction,
      copyNodeLink: (nodeId) => contextMenus.copyNodeLink(nodeId),
      pasteNodeLink: (nodeId) => contextMenus.pasteNodeLink(nodeId),
      get linkClipboard() {
        return contextMenus.linkClipboard;
      },
      gotoNode: (nodeId, opts) => gotoNode(store, canvasView, nodeId, opts),
      gotoAxis: (axisId) => gotoAxis(store, canvasView, axisId),
      focusSelection: () => focusSelection(store, canvasView, toast),
      followLink: (link2, fromNodeId) => followLink(store, dialog, toast, canvasView, link2, fromNodeId),
      focusAxisTitle,
      confirmDiscard
    };
    function registerFeatures(partial) {
      Object.assign(features, partial);
      topbarStatus.syncShortcutTitles();
      topbarStatus.render(lastInfo);
    }
    function destroy() {
      unsubscribeStore();
      window.removeEventListener("beforeunload", onBeforeUnload);
      panelEl.removeEventListener("keydown", onPanelKeyDown);
      for (const off of unbinders) off();
      topbarPopovers.destroy();
      panelResizer?.destroy();
      unfiledWorkbench?.destroy();
      unfiledResizer?.destroy();
      tabs.destroy?.();
      topbarStatus.destroy?.();
      keyboardPaste.destroy();
      detachNavBus();
      focusKeeper.destroy();
      canvasView.destroy();
      searchModal.close();
      menu.close();
      dialog.closeAll();
      toast.hide();
      assets.clear();
    }
    return {
      store,
      assets,
      toast,
      dialog,
      menu,
      tabs,
      topbarStatus,
      topbarPopovers,
      panelResizer,
      unfiledResizer,
      unfiledWorkbench,
      searchModal,
      canvasView,
      focusKeeper,
      panel,
      actions,
      registerFeatures,
      destroy
    };
  }

  // node_modules/idb/build/index.js
  var instanceOfAny = (object2, constructors) => constructors.some((c) => object2 instanceof c);
  var idbProxyableTypes;
  var cursorAdvanceMethods;
  function getIdbProxyableTypes() {
    return idbProxyableTypes || (idbProxyableTypes = [
      IDBIndex,
      IDBObjectStore,
      IDBCursor,
      IDBDatabase,
      IDBTransaction
    ]);
  }
  function getCursorAdvanceMethods() {
    return cursorAdvanceMethods || (cursorAdvanceMethods = ["advance", "continue", "continuePrimaryKey"].map((method) => IDBCursor.prototype[method]));
  }
  var transactionDoneMap = /* @__PURE__ */ new WeakMap();
  var transformCache = /* @__PURE__ */ new WeakMap();
  var reverseTransformCache = /* @__PURE__ */ new WeakMap();
  function promisifyRequest(request) {
    const promise = new Promise((resolve, reject) => {
      const unlisten = () => {
        request.removeEventListener("success", success);
        request.removeEventListener("error", error);
      };
      const success = () => {
        resolve(wrap(request.result));
        unlisten();
      };
      const error = () => {
        reject(request.error);
        unlisten();
      };
      request.addEventListener("success", success);
      request.addEventListener("error", error);
    });
    reverseTransformCache.set(promise, request);
    return promise;
  }
  function cacheDonePromiseForTransaction(tx) {
    if (transactionDoneMap.has(tx))
      return;
    const done = new Promise((resolve, reject) => {
      const unlisten = () => {
        tx.removeEventListener("complete", complete);
        tx.removeEventListener("error", error);
        tx.removeEventListener("abort", error);
      };
      const complete = () => {
        resolve();
        unlisten();
      };
      const error = () => {
        reject(tx.error || new DOMException("AbortError", "AbortError"));
        unlisten();
      };
      tx.addEventListener("complete", complete);
      tx.addEventListener("error", error);
      tx.addEventListener("abort", error);
    });
    transactionDoneMap.set(tx, done);
  }
  var idbProxyTraps = {
    get(target, prop, receiver) {
      if (target instanceof IDBTransaction) {
        if (prop === "done")
          return transactionDoneMap.get(target);
        if (prop === "store") {
          return receiver.objectStoreNames[1] ? void 0 : receiver.objectStore(receiver.objectStoreNames[0]);
        }
      }
      return wrap(target[prop]);
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
    has(target, prop) {
      if (target instanceof IDBTransaction && (prop === "done" || prop === "store")) {
        return true;
      }
      return prop in target;
    }
  };
  function replaceTraps(callback) {
    idbProxyTraps = callback(idbProxyTraps);
  }
  function wrapFunction(func) {
    if (getCursorAdvanceMethods().includes(func)) {
      return function(...args) {
        func.apply(unwrap(this), args);
        return wrap(this.request);
      };
    }
    return function(...args) {
      return wrap(func.apply(unwrap(this), args));
    };
  }
  function transformCachableValue(value) {
    if (typeof value === "function")
      return wrapFunction(value);
    if (value instanceof IDBTransaction)
      cacheDonePromiseForTransaction(value);
    if (instanceOfAny(value, getIdbProxyableTypes()))
      return new Proxy(value, idbProxyTraps);
    return value;
  }
  function wrap(value) {
    if (value instanceof IDBRequest)
      return promisifyRequest(value);
    if (transformCache.has(value))
      return transformCache.get(value);
    const newValue = transformCachableValue(value);
    if (!Object.is(newValue, value)) {
      transformCache.set(value, newValue);
      reverseTransformCache.set(newValue, value);
    }
    return newValue;
  }
  var unwrap = (value) => reverseTransformCache.get(value);
  function openDB(name, version, { blocked, upgrade, blocking, terminated } = {}) {
    const request = indexedDB.open(name, version);
    const openPromise = wrap(request);
    if (upgrade) {
      request.addEventListener("upgradeneeded", (event) => {
        upgrade(wrap(request.result), event.oldVersion, event.newVersion, wrap(request.transaction), event);
      });
    }
    if (blocked) {
      request.addEventListener("blocked", (event) => blocked(
        // Casting due to https://github.com/microsoft/TypeScript-DOM-lib-generator/pull/1405
        event.oldVersion,
        event.newVersion,
        event
      ));
    }
    openPromise.then((db) => {
      if (terminated)
        db.addEventListener("close", () => terminated());
      if (blocking) {
        db.addEventListener("versionchange", (event) => blocking(event.oldVersion, event.newVersion, event));
      }
    }).catch(() => {
    });
    return openPromise;
  }
  var readMethods = ["get", "getKey", "getAll", "getAllKeys", "count"];
  var writeMethods = ["put", "add", "delete", "clear"];
  var cachedMethods = {};
  function getMethod(target, prop) {
    if (!(target instanceof IDBDatabase && !(prop in target) && typeof prop === "string")) {
      return;
    }
    if (cachedMethods[prop])
      return cachedMethods[prop];
    const targetFuncName = prop.replace(/FromIndex$/, "");
    const useIndex = prop !== targetFuncName;
    const isWrite = writeMethods.includes(targetFuncName);
    if (
      // Bail if the target doesn't exist on the target. Eg, getAll isn't in Edge.
      !(targetFuncName in (useIndex ? IDBIndex : IDBObjectStore).prototype) || !(isWrite || readMethods.includes(targetFuncName))
    ) {
      return;
    }
    const method = async function(storeName, ...args) {
      const tx = this.transaction(storeName, isWrite ? "readwrite" : "readonly");
      let target2 = tx.store;
      if (useIndex)
        target2 = target2.index(args.shift());
      return (await Promise.all([
        target2[targetFuncName](...args),
        isWrite && tx.done
      ]))[0];
    };
    return cachedMethods[prop] = method;
  }
  replaceTraps((oldTraps) => ({
    ...oldTraps,
    get: (target, prop, receiver) => getMethod(target, prop) || oldTraps.get(target, prop, receiver),
    has: (target, prop) => !!getMethod(target, prop) || oldTraps.has(target, prop)
  }));
  var advanceMethodProps = ["advance", "continue", "continuePrimaryKey"];
  var methodMap = {};
  var advanceResults = /* @__PURE__ */ new WeakMap();
  var ittrProxiedCursorToOriginalProxy = /* @__PURE__ */ new WeakMap();
  var cursorIteratorTraps = {
    get(target, prop) {
      if (!advanceMethodProps.includes(prop))
        return target[prop];
      let cachedFunc = methodMap[prop];
      if (!cachedFunc) {
        cachedFunc = methodMap[prop] = function(...args) {
          advanceResults.set(this, ittrProxiedCursorToOriginalProxy.get(this)[prop](...args));
        };
      }
      return cachedFunc;
    }
  };
  async function* iterate(...args) {
    let cursor = this;
    if (!(cursor instanceof IDBCursor)) {
      cursor = await cursor.openCursor(...args);
    }
    if (!cursor)
      return;
    cursor = cursor;
    const proxiedCursor = new Proxy(cursor, cursorIteratorTraps);
    ittrProxiedCursorToOriginalProxy.set(proxiedCursor, cursor);
    reverseTransformCache.set(proxiedCursor, unwrap(cursor));
    while (cursor) {
      yield proxiedCursor;
      cursor = await (advanceResults.get(proxiedCursor) || cursor.continue());
      advanceResults.delete(proxiedCursor);
    }
  }
  function isIteratorProp(target, prop) {
    return prop === Symbol.asyncIterator && instanceOfAny(target, [IDBIndex, IDBObjectStore, IDBCursor]) || prop === "iterate" && instanceOfAny(target, [IDBIndex, IDBObjectStore]);
  }
  replaceTraps((oldTraps) => ({
    ...oldTraps,
    get(target, prop, receiver) {
      if (isIteratorProp(target, prop))
        return iterate;
      return oldTraps.get(target, prop, receiver);
    },
    has(target, prop) {
      return isIteratorProp(target, prop) || oldTraps.has(target, prop);
    }
  }));

  // src/platform/asset-handle-db.ts
  var DB_NAME = "timeline-edit-asset-handles";
  var DB_VERSION = 1;
  var STORE_NAME = "handles";
  var memHandles = /* @__PURE__ */ new Map();
  var dbPromise = null;
  function hasIndexedDb() {
    try {
      return typeof globalThis.indexedDB !== "undefined" && globalThis.indexedDB !== null;
    } catch {
      return false;
    }
  }
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!hasIndexedDb()) {
        reject(new Error("IndexedDB 不可用"));
        return;
      }
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
          }
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error("打开素材句柄缓存失败"));
      };
    });
    return dbPromise;
  }
  async function saveAssetHandle(assetId, handle) {
    if (!assetId || !handle) return false;
    memHandles.set(assetId, handle);
    if (!hasIndexedDb()) return true;
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({ id: assetId, handle });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("写入素材句柄失败"));
      });
      return true;
    } catch {
      return false;
    }
  }
  async function getAssetHandle(assetId) {
    if (!assetId) return null;
    const cached = memHandles.get(assetId);
    if (cached) return cached;
    if (!hasIndexedDb()) return null;
    try {
      const db = await openDb();
      const record = await new Promise(
        (resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const req = tx.objectStore(STORE_NAME).get(assetId);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error("读取素材句柄失败"));
        }
      );
      const handle = record?.handle ?? null;
      if (handle) memHandles.set(assetId, handle);
      return handle;
    } catch {
      return null;
    }
  }

  // src/platform/fsio.ts
  function getErrorName(err) {
    if (err && typeof err === "object" && "name" in err) {
      return String(err.name ?? "");
    }
    return "";
  }
  function toBlobPart2(bytes) {
    if (bytes.buffer instanceof ArrayBuffer) {
      return bytes;
    }
    return bytes.slice();
  }
  function isSafeRelativePath(relPath) {
    if (typeof relPath !== "string" || !relPath) return false;
    if (/[\x00-\x1f]/.test(relPath) || relPath.includes("\\")) return false;
    if (relPath.startsWith("/") || /^[a-zA-Z]:/.test(relPath)) return false;
    const parts = relPath.split("/");
    for (const seg of parts) {
      if (!seg || seg === "." || seg === "..") return false;
    }
    return true;
  }
  function parseProjectJson(text) {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${PROJECT_FILE_NAME} 已损坏，无法解析`);
    }
  }
  async function writeBytesToWritable(writable, bytes) {
    if (typeof writable.write === "function") {
      const target = writable;
      try {
        await target.write(bytes);
        await target.close();
      } catch (err) {
        await target.abort?.(err)?.catch(() => {
        });
        throw err;
      }
      return;
    }
    const writer = writable.getWriter();
    try {
      await writer.write(bytes);
      await writer.close();
    } catch (err) {
      await writer.abort?.(err)?.catch(() => {
      });
      throw err;
    }
  }
  async function ensureDirPermission(handle, mode) {
    if (!handle) return false;
    if (typeof handle.queryPermission !== "function") return true;
    try {
      const current2 = await handle.queryPermission({ mode });
      if (current2 === "granted") return true;
      if (typeof handle.requestPermission !== "function") return false;
      return await handle.requestPermission({ mode }) === "granted";
    } catch {
      return false;
    }
  }
  async function readFileAtRelPath(rootDir, relPath) {
    if (!isSafeRelativePath(relPath)) {
      throw new Error(`不安全的文件路径：${relPath}`);
    }
    const parts = relPath.split("/");
    let dir = rootDir;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: false });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1], { create: false });
    const file = await fh.getFile();
    return new Uint8Array(await file.arrayBuffer());
  }
  async function writeFileAtRelPath(rootDir, relPath, bytes) {
    if (!isSafeRelativePath(relPath)) {
      throw new Error(`不安全的文件路径：${relPath}`);
    }
    const parts = relPath.split("/");
    let dir = rootDir;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fh.createWritable();
    await writeBytesToWritable(writable, bytes);
  }
  async function hasAnyEntry(dir) {
    if (typeof dir.entries !== "function") return false;
    for await (const _entry of dir.entries()) {
      return true;
    }
    return false;
  }
  async function hasTimelineJson(dir) {
    try {
      await dir.getFileHandle(PROJECT_FILE_NAME, { create: false });
      return true;
    } catch {
      return false;
    }
  }
  function triggerBlobDownload(blob, name) {
    const url = URL.createObjectURL(blob);
    const link2 = document.createElement("a");
    link2.href = url;
    link2.download = name;
    document.body.appendChild(link2);
    link2.click();
    document.body.removeChild(link2);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 2e3);
  }
  function readLocalFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => {
        reject(new Error(`读取文件「${file?.name || "未知文件"}」失败`));
      };
      reader.onload = () => {
        if (!(reader.result instanceof ArrayBuffer)) {
          reject(new Error(`读取文件「${file?.name || "未知文件"}」失败`));
          return;
        }
        const pathVal = file.path;
        resolve({
          name: file.name,
          type: file.type || guessMime(file.name),
          path: typeof pathVal === "string" ? pathVal : "",
          size: file.size,
          bytes: new Uint8Array(reader.result)
        });
      };
      reader.readAsArrayBuffer(file);
    });
  }
  function stableProjectIdFromDir(dirName) {
    const safe = safeFileName(dirName || "project");
    return `prj_${safe}`;
  }
  function createProjectFsio(opts) {
    const { store, assets, confirmOverwriteDirty, confirmOverwriteProject } = opts;
    let dirHandle = null;
    let folderName = "";
    let localBaseJson = "";
    let projectId = "";
    let sessionEpoch = 0;
    const writtenAssets = /* @__PURE__ */ new Set();
    function getPickerWindow() {
      return typeof window !== "undefined" ? window : globalThis;
    }
    function supportsHandles() {
      const win = getPickerWindow();
      return typeof win.showDirectoryPicker === "function";
    }
    function assetSignature(id, file, byteLength) {
      return `${id}\0${file}\0${byteLength}`;
    }
    async function readDirectory(target) {
      if (!target) {
        throw new Error("没有可读取的项目文件夹句柄");
      }
      const readable = await ensureDirPermission(target, "read");
      if (!readable) {
        throw new DOMException("未获得项目文件夹读取权限", "NotAllowedError");
      }
      let rawBytes;
      try {
        rawBytes = await readFileAtRelPath(target, PROJECT_FILE_NAME);
      } catch (err) {
        if (getErrorName(err) === "NotFoundError") {
          throw new Error(`所选文件夹中没有 ${PROJECT_FILE_NAME}，不是时间轴项目文件夹`);
        }
        throw err;
      }
      const jsonText = new TextDecoder("utf-8").decode(rawBytes);
      const raw = parseProjectJson(jsonText);
      const checked = normalizeProject(raw);
      const assetBytes = {};
      for (const id of Object.keys(checked.project.assets)) {
        if (!hasOwn(checked.project.assets, id)) continue;
        const asset = checked.project.assets[id];
        if (!asset || asset.mode !== "embed" || !asset.file) continue;
        if (!isSafeRelativePath(asset.file)) continue;
        try {
          assetBytes[id] = await readFileAtRelPath(target, asset.file);
        } catch {
        }
      }
      return {
        jsonText,
        raw,
        project: checked.project,
        warnings: checked.warnings,
        name: target.name || "",
        assetBytes
      };
    }
    async function restorePathAssetsFromHandles(project) {
      const ids = Object.keys(project.assets);
      for (const id of ids) {
        if (!hasOwn(project.assets, id)) continue;
        const asset = project.assets[id];
        if (!asset || asset.mode !== "path" || assets.has(id)) continue;
        const fh = await getAssetHandle(id);
        if (!fh) continue;
        const permHandle = fh;
        if (typeof permHandle.queryPermission === "function") {
          try {
            if (await permHandle.queryPermission({ mode: "read" }) !== "granted") continue;
          } catch {
            continue;
          }
        }
        try {
          const file = await fh.getFile();
          const bytes = new Uint8Array(await file.arrayBuffer());
          assets.adopt(id, bytes, file.type || asset.mime || guessMime(asset.name));
        } catch {
        }
      }
    }
    async function openDirectory(target) {
      const startRev = store.rev;
      const result = await readDirectory(target);
      if (store.rev !== startRev && store.isDirty()) {
        if (confirmOverwriteDirty) {
          const ok = await confirmOverwriteDirty();
          if (!ok) {
            throw new DOMException("用户取消覆盖未保存修改", "AbortError");
          }
        } else {
          throw new Error("打开项目期间检测到新的未保存修改，已中止载入以保护当前内容");
        }
      }
      const previous = /* @__PURE__ */ new Map();
      for (const id of Object.keys(store.project.assets)) {
        if (!hasOwn(store.project.assets, id)) continue;
        const prevAsset = store.project.assets[id];
        const prevBytes = assets.bytesOf(id);
        if (prevAsset && prevBytes) {
          previous.set(id, { name: prevAsset.name, path: prevAsset.path, bytes: prevBytes });
        }
      }
      sessionEpoch++;
      assets.clear();
      writtenAssets.clear();
      let restored = 0;
      for (const id of Object.keys(result.project.assets)) {
        if (!hasOwn(result.project.assets, id)) continue;
        const asset = result.project.assets[id];
        if (!asset) continue;
        const bytes = hasOwn(result.assetBytes, id) ? result.assetBytes[id] : void 0;
        if (asset.mode === "embed" && bytes) {
          assets.adopt(id, bytes, asset.mime);
          const fileRel = asset.file || `assets/${id}.${ext(asset.name) || "bin"}`;
          writtenAssets.add(assetSignature(id, fileRel, bytes.byteLength));
          restored++;
        } else if (asset.mode === "path") {
          const old = previous.get(id);
          if (old && old.name === asset.name && old.path === asset.path) {
            assets.adopt(id, old.bytes, asset.mime);
            restored++;
          }
        }
      }
      await restorePathAssetsFromHandles(result.project);
      dirHandle = target;
      folderName = target.name || "";
      projectId = stableProjectIdFromDir(folderName);
      const savedAt = (/* @__PURE__ */ new Date()).toISOString();
      store.load(result.project, {
        unsaved: false,
        savedAt,
        savedKind: "file"
      });
      localBaseJson = store.serialize();
      const missing = assets.missingIds(result.project).length;
      return {
        warnings: result.warnings,
        restored,
        missing,
        name: folderName,
        dirHandle: target,
        project: result.project
      };
    }
    async function pickProjectDirectory() {
      const win = getPickerWindow();
      if (typeof win.showDirectoryPicker !== "function") {
        throw new Error("当前浏览器不支持直接读写本地文件夹，请使用 Chrome 或 Edge 打开");
      }
      return await win.showDirectoryPicker({
        id: PICKER_ID_PROJECT,
        mode: "readwrite"
      });
    }
    async function pickDirectoryForSave() {
      return await pickProjectDirectory();
    }
    async function open() {
      const picked = await pickProjectDirectory();
      if (!picked) return null;
      return await openDirectory(picked);
    }
    async function writeProjectAssetsAndJson(target, project, jsonText, extraBytes, useIncrementalCache = false) {
      let skipped = 0;
      let writtenCount = 0;
      const projectAssets = project.assets || {};
      for (const id of Object.keys(projectAssets)) {
        if (!hasOwn(projectAssets, id)) continue;
        const asset = projectAssets[id];
        if (!asset || asset.mode !== "embed") continue;
        const extra = extraBytes && hasOwn(extraBytes, id) ? extraBytes[id] : void 0;
        const bytes = extra ?? assets.bytesOf(id);
        if (!bytes) {
          skipped++;
          continue;
        }
        const relPath = asset.file || `assets/${id}.${ext(asset.name) || "bin"}`;
        if (!isSafeRelativePath(relPath)) {
          skipped++;
          continue;
        }
        const sig = assetSignature(id, relPath, bytes.byteLength);
        if (useIncrementalCache && writtenAssets.has(sig)) {
          continue;
        }
        await writeFileAtRelPath(target, relPath, bytes);
        if (useIncrementalCache) {
          writtenAssets.add(sig);
        }
        writtenCount++;
      }
      const encoded = new TextEncoder().encode(jsonText);
      await writeFileAtRelPath(target, PROJECT_FILE_NAME, encoded);
      return { skipped, writtenCount };
    }
    async function resolveSaveTarget(picked, ensureSubfolderIfNonEmpty) {
      if (!ensureSubfolderIfNonEmpty) return picked;
      const alreadyProject = await hasTimelineJson(picked);
      if (alreadyProject) {
        if (picked !== dirHandle && confirmOverwriteProject) {
          const ok = await confirmOverwriteProject(picked.name || "该文件夹");
          if (!ok) {
            throw new DOMException("用户取消覆盖已有项目", "AbortError");
          }
        }
        return picked;
      }
      const nonEmpty = await hasAnyEntry(picked);
      if (!nonEmpty) return picked;
      const baseName3 = safeFileName(store.project.meta.title || "未命名项目");
      return await picked.getDirectoryHandle(baseName3, { create: true });
    }
    async function saveToDirectory(target, saveOpts) {
      const writable = await ensureDirPermission(target, "readwrite");
      if (!writable) {
        throw new DOMException("未获得项目文件夹写入权限", "NotAllowedError");
      }
      const resolvedDir = await resolveSaveTarget(
        target,
        saveOpts?.ensureSubfolderIfNonEmpty === true
      );
      if (resolvedDir !== dirHandle || saveOpts?.forceAllAssets) {
        writtenAssets.clear();
      }
      const rev = store.rev;
      const jsonText = store.serialize();
      const project = JSON.parse(jsonText);
      const { skipped, writtenCount } = await writeProjectAssetsAndJson(
        resolvedDir,
        project,
        jsonText,
        null,
        true
      );
      dirHandle = resolvedDir;
      folderName = resolvedDir.name || safeFileName(project.meta.title);
      projectId = projectId || stableProjectIdFromDir(folderName);
      localBaseJson = jsonText;
      return {
        mode: "handle",
        name: folderName,
        skipped,
        savedRev: rev,
        baseJson: jsonText,
        dirHandle: resolvedDir,
        writtenAssets: writtenCount
      };
    }
    async function save() {
      if (!dirHandle) {
        return await saveAs();
      }
      return await saveToDirectory(dirHandle, { ensureSubfolderIfNonEmpty: false });
    }
    async function saveAs() {
      const picked = await pickDirectoryForSave();
      if (!picked) {
        throw new DOMException("用户取消选择文件夹", "AbortError");
      }
      projectId = "";
      return await saveToDirectory(picked, {
        ensureSubfolderIfNonEmpty: true,
        forceAllAssets: true
      });
    }
    async function writeProjectToDirectory(target, project, extraBytes) {
      const writable = await ensureDirPermission(target, "readwrite");
      if (!writable) {
        throw new DOMException("未获得项目文件夹写入权限", "NotAllowedError");
      }
      const jsonText = JSON.stringify(project, null, 2);
      const { writtenCount } = await writeProjectAssetsAndJson(
        target,
        project,
        jsonText,
        extraBytes,
        false
      );
      return {
        mode: "handle",
        name: target.name || "",
        writtenAssets: writtenCount
      };
    }
    async function relink(files) {
      const startEpoch = sessionEpoch;
      const loaded = await Promise.all(
        files.map((file) => readLocalFile(file).catch(() => null))
      );
      if (sessionEpoch !== startEpoch) {
        return { matched: 0, stillMissing: assets.missingIds(store.project).length };
      }
      const byName = /* @__PURE__ */ new Map();
      const byPath = /* @__PURE__ */ new Map();
      for (const item of loaded) {
        if (!item) continue;
        if (item.name && !byName.has(item.name.toLowerCase())) {
          byName.set(item.name.toLowerCase(), item);
        }
        if (item.path && !byPath.has(item.path.toLowerCase())) {
          byPath.set(item.path.toLowerCase(), item);
        }
      }
      let matched = 0;
      const projectAssets = store.project.assets;
      for (const id of Object.keys(projectAssets)) {
        if (!hasOwn(projectAssets, id) || assets.has(id)) continue;
        const asset = projectAssets[id];
        if (!asset) continue;
        const candidate = (asset.path ? byPath.get(asset.path.toLowerCase()) : void 0) ?? (asset.name ? byName.get(asset.name.toLowerCase()) : void 0);
        if (candidate) {
          assets.adopt(id, candidate.bytes, candidate.type || asset.mime || guessMime(asset.name));
          matched++;
        }
      }
      return {
        matched,
        stillMissing: assets.missingIds(store.project).length
      };
    }
    function reset() {
      sessionEpoch++;
      dirHandle = null;
      folderName = "";
      localBaseJson = "";
      projectId = "";
      writtenAssets.clear();
      assets.clear();
    }
    function adoptDirectory(handle, name, baseJson) {
      dirHandle = handle ?? null;
      folderName = name ?? handle?.name ?? "";
      projectId = folderName ? stableProjectIdFromDir(folderName) : "";
      if (typeof baseJson === "string") {
        localBaseJson = baseJson;
      }
      writtenAssets.clear();
    }
    function adoptFileName(name) {
      folderName = name ?? "";
      if (!folderName) {
        dirHandle = null;
        projectId = "";
        localBaseJson = "";
        writtenAssets.clear();
      }
    }
    function setBase(json) {
      localBaseJson = typeof json === "string" ? json : "";
    }
    function invalidateWrittenAssets() {
      writtenAssets.clear();
    }
    function downloadBytes2(bytes, name, mime = "application/octet-stream") {
      const blob = new Blob([toBlobPart2(bytes)], { type: mime });
      triggerBlobDownload(blob, name);
    }
    return {
      open,
      openDirectory,
      readDirectory,
      save,
      saveAs,
      pickProjectDirectory,
      pickDirectoryForSave,
      saveToDirectory,
      writeProjectToDirectory,
      relink,
      reset,
      adoptDirectory,
      adoptFileName,
      setBase,
      invalidateWrittenAssets,
      downloadBytes: downloadBytes2,
      supportsHandles,
      get fileName() {
        return folderName;
      },
      get hasHandle() {
        return dirHandle !== null;
      },
      get handle() {
        return dirHandle;
      },
      get baseJson() {
        return localBaseJson;
      },
      get projectId() {
        return projectId;
      }
    };
  }

  // src/platform/draft-db.ts
  var DB_NAME2 = "timeline-edit";
  var DB_VERSION2 = 1;
  var DRAFT_STORE = "drafts";
  var BACKUP_DB_NAME = "timeline-edit-backups";
  var BACKUP_DB_VERSION = 1;
  var BACKUP_STORE = "backups";
  var BACKUP_KEY = "latest";
  var DRAFTS_DIR_NAME = "drafts";
  var BACKUP_DIR_NAME = "_backup";
  var DRAFT_META_FILE = "draft-meta.json";
  var MUTE_KEY = "timeline-edit.draft.muted";
  function isIndexedDbAvailable() {
    try {
      return typeof globalThis.indexedDB !== "undefined" && globalThis.indexedDB !== null;
    } catch {
      return false;
    }
  }
  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }
  function safeDraftFolder(key) {
    const clean = key.replace(/[^a-zA-Z0-9_-]/g, "_");
    return clean || "draft";
  }
  function normalizeDraftRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw;
    if (typeof r.key !== "string" || !r.key) return null;
    const updatedAt = typeof r.updatedAt === "string" && r.updatedAt ? r.updatedAt : (/* @__PURE__ */ new Date(0)).toISOString();
    const manual = r.manual === true;
    const rawKind = r.savedKind;
    const savedKind = manual && (rawKind === "file" || rawKind === "draft") ? rawKind : "";
    return {
      key: r.key,
      title: typeof r.title === "string" && r.title ? r.title : "未命名项目",
      fileName: typeof r.fileName === "string" ? r.fileName : "",
      json: typeof r.json === "string" ? r.json : "",
      createdAt: typeof r.createdAt === "string" && r.createdAt ? r.createdAt : updatedAt,
      updatedAt,
      savedAt: manual && typeof r.savedAt === "string" ? r.savedAt : "",
      savedKind,
      manual,
      dirty: typeof r.dirty === "boolean" ? r.dirty : true,
      fileHandle: r.fileHandle ?? null,
      baseJson: typeof r.baseJson === "string" ? r.baseJson : "",
      baseAt: typeof r.baseAt === "string" ? r.baseAt : ""
    };
  }
  function normalizeBackupRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw;
    const bytes = toUint8Array(r.bytes);
    const json = typeof r.json === "string" && r.json ? r.json : bytes.byteLength > 0 ? new TextDecoder("utf-8").decode(bytes) : "";
    return {
      key: typeof r.key === "string" && r.key ? r.key : BACKUP_KEY,
      at: typeof r.at === "string" && r.at ? r.at : (/* @__PURE__ */ new Date(0)).toISOString(),
      fileName: typeof r.fileName === "string" ? r.fileName : "",
      handle: r.handle ?? null,
      json,
      bytes: bytes.byteLength > 0 ? bytes : new TextEncoder().encode(json),
      previousRecord: normalizeDraftRecord(r.previousRecord),
      previousKey: typeof r.previousKey === "string" ? r.previousKey : ""
    };
  }
  function newDraftKey() {
    return `dr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
  function createDraftDb(opts) {
    const getRootDir = opts?.getRootDir ?? (() => null);
    let warned = false;
    let mutedMemory = false;
    const memDrafts = /* @__PURE__ */ new Map();
    const memBackups = /* @__PURE__ */ new Map();
    let draftDbPromise = null;
    let backupDbPromise = null;
    function isCloneError(err) {
      if (!err || typeof err !== "object") return false;
      const name = "name" in err ? String(err.name ?? "") : "";
      return name === "DataCloneError";
    }
    function warnOnce(err) {
      if (warned) return;
      warned = true;
      const msg = err instanceof Error ? err.message : String(err ?? "未知错误");
      console.warn("自动草稿不可用，改动只留在内存里：", msg);
    }
    function isMuted() {
      try {
        return globalThis.sessionStorage.getItem(MUTE_KEY) === "1";
      } catch {
        return mutedMemory;
      }
    }
    function setMuted(on) {
      mutedMemory = Boolean(on);
      try {
        if (on) globalThis.sessionStorage.setItem(MUTE_KEY, "1");
        else globalThis.sessionStorage.removeItem(MUTE_KEY);
      } catch {
      }
    }
    function getDraftDb() {
      if (!draftDbPromise) {
        const opening = openDB(DB_NAME2, DB_VERSION2, {
          upgrade(db) {
            if (!db.objectStoreNames.contains(DRAFT_STORE)) {
              db.createObjectStore(DRAFT_STORE, { keyPath: "key" });
            }
          },
          blocking() {
            draftDbPromise?.then((db) => db.close()).catch(() => {
            });
            draftDbPromise = null;
          },
          terminated() {
            draftDbPromise = null;
          }
        }).catch((err) => {
          draftDbPromise = null;
          throw err;
        });
        draftDbPromise = opening;
      }
      return draftDbPromise;
    }
    function getBackupDb() {
      if (!backupDbPromise) {
        const opening = openDB(BACKUP_DB_NAME, BACKUP_DB_VERSION, {
          upgrade(db) {
            if (!db.objectStoreNames.contains(BACKUP_STORE)) {
              db.createObjectStore(BACKUP_STORE, { keyPath: "key" });
            }
          },
          blocking() {
            backupDbPromise?.then((db) => db.close()).catch(() => {
            });
            backupDbPromise = null;
          },
          terminated() {
            backupDbPromise = null;
          }
        }).catch((err) => {
          backupDbPromise = null;
          throw err;
        });
        backupDbPromise = opening;
      }
      return backupDbPromise;
    }
    async function getWritableDraftsRoot() {
      const root = getRootDir();
      if (!root) return null;
      const ok = await ensureDirPermission(root, "readwrite");
      if (!ok) return null;
      try {
        return await root.getDirectoryHandle(DRAFTS_DIR_NAME, { create: true });
      } catch {
        return null;
      }
    }
    async function getReadableDraftsRoot() {
      const root = getRootDir();
      if (!root) return null;
      const ok = await ensureDirPermission(root, "read");
      if (!ok) return null;
      try {
        return await root.getDirectoryHandle(DRAFTS_DIR_NAME, { create: false });
      } catch {
        return null;
      }
    }
    async function writeDraftToFs(record) {
      const draftsRoot = await getWritableDraftsRoot();
      if (!draftsRoot) return false;
      try {
        const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(record.key), {
          create: true
        });
        const enc = new TextEncoder();
        const meta = {
          key: record.key,
          title: record.title,
          fileName: record.fileName,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          savedAt: record.savedAt,
          savedKind: record.savedKind,
          manual: record.manual,
          dirty: record.dirty,
          baseJson: record.baseJson,
          baseAt: record.baseAt
        };
        await writeFileAtRelPath(subDir, DRAFT_META_FILE, enc.encode(JSON.stringify(meta, null, 2)));
        await writeFileAtRelPath(subDir, PROJECT_FILE_NAME, enc.encode(record.json));
        return true;
      } catch {
        return false;
      }
    }
    async function readDraftFromFsDir(subDir) {
      try {
        const metaBytes = await readFileAtRelPath(subDir, DRAFT_META_FILE);
        const meta = JSON.parse(new TextDecoder("utf-8").decode(metaBytes));
        const jsonBytes = await readFileAtRelPath(subDir, PROJECT_FILE_NAME);
        const jsonText = new TextDecoder("utf-8").decode(jsonBytes);
        return normalizeDraftRecord({ ...meta, json: jsonText });
      } catch {
        return null;
      }
    }
    async function removeDraftFromFs(key) {
      const draftsRoot = await getWritableDraftsRoot();
      if (!draftsRoot || typeof draftsRoot.removeEntry !== "function") return;
      try {
        await draftsRoot.removeEntry(safeDraftFolder(key), { recursive: true });
      } catch {
      }
    }
    async function put(record) {
      const clean = normalizeDraftRecord(record);
      if (!clean) return false;
      memDrafts.set(clean.key, clean);
      let wroteIdb = false;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getDraftDb();
          try {
            await db.put(DRAFT_STORE, clean);
          } catch (err) {
            if (!isCloneError(err)) throw err;
            await db.put(DRAFT_STORE, { ...clean, fileHandle: null });
          }
          wroteIdb = true;
        } catch (err) {
          warnOnce(err);
        }
      }
      const wroteFs = await writeDraftToFs(clean);
      return wroteIdb || wroteFs;
    }
    async function get2(key) {
      if (!key) return null;
      let best = memDrafts.get(key) ?? null;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getDraftDb();
          const idbRec = normalizeDraftRecord(await db.get(DRAFT_STORE, key));
          if (idbRec) {
            if (!best || idbRec.updatedAt >= best.updatedAt) {
              best = { ...idbRec, fileHandle: best?.fileHandle ?? idbRec.fileHandle };
            }
          }
        } catch (err) {
          warnOnce(err);
        }
      }
      const draftsRoot = await getReadableDraftsRoot();
      if (draftsRoot) {
        try {
          const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(key), { create: false });
          const fsRec = await readDraftFromFsDir(subDir);
          if (fsRec) {
            if (!best || fsRec.updatedAt >= best.updatedAt) {
              best = { ...fsRec, fileHandle: best?.fileHandle ?? fsRec.fileHandle };
            }
          }
        } catch {
        }
      }
      return best;
    }
    async function list2() {
      const map = /* @__PURE__ */ new Map();
      for (const [k, rec] of memDrafts) {
        map.set(k, rec);
      }
      if (isIndexedDbAvailable()) {
        try {
          const db = await getDraftDb();
          const rawList = await db.getAll(DRAFT_STORE);
          for (const item of rawList) {
            const clean = normalizeDraftRecord(item);
            if (!clean) continue;
            const prev = map.get(clean.key);
            if (!prev || clean.updatedAt >= prev.updatedAt) {
              map.set(clean.key, { ...clean, fileHandle: prev?.fileHandle ?? clean.fileHandle });
            }
          }
        } catch (err) {
          warnOnce(err);
        }
      }
      const draftsRoot = await getReadableDraftsRoot();
      if (draftsRoot && typeof draftsRoot.entries === "function") {
        try {
          for await (const [name, entry] of draftsRoot.entries()) {
            if (name === BACKUP_DIR_NAME || name.startsWith("_")) continue;
            if (!entry || entry.kind === void 0 && typeof entry.getFileHandle !== "function") {
              continue;
            }
            if (typeof entry.getFileHandle !== "function") continue;
            const fsRec = await readDraftFromFsDir(entry);
            if (!fsRec) continue;
            const prev = map.get(fsRec.key);
            if (!prev || fsRec.updatedAt >= prev.updatedAt) {
              map.set(fsRec.key, { ...fsRec, fileHandle: prev?.fileHandle ?? fsRec.fileHandle });
            }
          }
        } catch {
        }
      }
      const out = Array.from(map.values());
      out.sort((a, b) => {
        const byTime = b.updatedAt.localeCompare(a.updatedAt);
        if (byTime !== 0) return byTime;
        return b.createdAt.localeCompare(a.createdAt);
      });
      return out;
    }
    async function remove(key) {
      if (!key) return false;
      memDrafts.delete(key);
      let ok = false;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getDraftDb();
          await db.delete(DRAFT_STORE, key);
          ok = true;
        } catch (err) {
          warnOnce(err);
        }
      }
      await removeDraftFromFs(key);
      return ok || getRootDir() !== null;
    }
    async function clearAll() {
      memDrafts.clear();
      let ok = false;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getDraftDb();
          await db.clear(DRAFT_STORE);
          ok = true;
        } catch (err) {
          warnOnce(err);
        }
      }
      const draftsRoot = await getWritableDraftsRoot();
      if (draftsRoot && typeof draftsRoot.entries === "function" && typeof draftsRoot.removeEntry === "function") {
        try {
          const names = [];
          for await (const [name] of draftsRoot.entries()) {
            if (name !== BACKUP_DIR_NAME) names.push(name);
          }
          for (const name of names) {
            await draftsRoot.removeEntry(name, { recursive: true }).catch(() => {
            });
          }
          ok = true;
        } catch {
        }
      }
      return ok;
    }
    async function putBackup(entry) {
      if (!entry) return false;
      const slotKey = typeof entry.previousKey === "string" && entry.previousKey.trim() ? entry.previousKey.trim() : BACKUP_KEY;
      const rawBytes = toUint8Array(entry.bytes);
      const json = typeof entry.json === "string" && entry.json ? entry.json : rawBytes.byteLength > 0 ? new TextDecoder("utf-8").decode(rawBytes) : "";
      const clean = {
        key: slotKey,
        at: typeof entry.at === "string" && entry.at ? entry.at : (/* @__PURE__ */ new Date()).toISOString(),
        fileName: typeof entry.fileName === "string" ? entry.fileName : "",
        handle: entry.handle ?? null,
        json,
        bytes: rawBytes.byteLength > 0 ? rawBytes : new TextEncoder().encode(json),
        previousRecord: normalizeDraftRecord(entry.previousRecord),
        previousKey: typeof entry.previousKey === "string" ? entry.previousKey : ""
      };
      memBackups.set(slotKey, clean);
      let ok = true;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getBackupDb();
          try {
            await db.put(BACKUP_STORE, clean);
          } catch (err) {
            if (!isCloneError(err)) throw err;
            await db.put(BACKUP_STORE, {
              ...clean,
              handle: null,
              previousRecord: clean.previousRecord ? { ...clean.previousRecord, fileHandle: null } : null
            });
          }
          ok = true;
        } catch (err) {
          warnOnce(err);
        }
      }
      const draftsRoot = await getWritableDraftsRoot();
      if (draftsRoot) {
        try {
          const bkDir = await draftsRoot.getDirectoryHandle(BACKUP_DIR_NAME, { create: true });
          const enc = new TextEncoder();
          const meta = {
            key: clean.key,
            at: clean.at,
            fileName: clean.fileName,
            previousRecord: clean.previousRecord,
            previousKey: clean.previousKey
          };
          await writeFileAtRelPath(bkDir, `${safeDraftFolder(slotKey)}.meta.json`, enc.encode(JSON.stringify(meta, null, 2)));
          await writeFileAtRelPath(bkDir, `${safeDraftFolder(slotKey)}.timeline.json`, enc.encode(clean.json));
          ok = true;
        } catch {
        }
      }
      return ok;
    }
    async function getBackup(key) {
      if (key) {
        const mem = memBackups.get(key) ?? null;
        if (isIndexedDbAvailable()) {
          try {
            const db = await getBackupDb();
            const raw = await db.get(BACKUP_STORE, key);
            const idbRec = normalizeBackupRecord(raw);
            if (idbRec && (!mem || idbRec.at >= mem.at)) {
              return { ...idbRec, handle: mem?.handle ?? idbRec.handle };
            }
          } catch (err) {
            warnOnce(err);
          }
        }
        return mem;
      }
      const map = /* @__PURE__ */ new Map();
      for (const [k, rec] of memBackups) map.set(k, rec);
      if (isIndexedDbAvailable()) {
        try {
          const db = await getBackupDb();
          const all = await db.getAll(BACKUP_STORE);
          for (const item of all) {
            const clean = normalizeBackupRecord(item);
            if (!clean) continue;
            const prev = map.get(clean.key);
            if (!prev || clean.at >= prev.at) {
              map.set(clean.key, { ...clean, handle: prev?.handle ?? clean.handle });
            }
          }
        } catch (err) {
          warnOnce(err);
        }
      }
      const out = Array.from(map.values());
      if (out.length === 0) return null;
      out.sort((a, b) => b.at.localeCompare(a.at));
      return out[0] ?? null;
    }
    async function clearBackup(key) {
      if (key) memBackups.delete(key);
      else memBackups.clear();
      let ok = false;
      if (isIndexedDbAvailable()) {
        try {
          const db = await getBackupDb();
          if (key) await db.delete(BACKUP_STORE, key);
          else await db.clear(BACKUP_STORE);
          ok = true;
        } catch (err) {
          warnOnce(err);
        }
      }
      const draftsRoot = await getWritableDraftsRoot();
      if (draftsRoot && typeof draftsRoot.removeEntry === "function") {
        try {
          if (!key) {
            await draftsRoot.removeEntry(BACKUP_DIR_NAME, { recursive: true });
          } else {
            const bkDir = await draftsRoot.getDirectoryHandle(BACKUP_DIR_NAME, { create: false });
            await bkDir.removeEntry?.(`${safeDraftFolder(key)}.meta.json`).catch(() => {
            });
            await bkDir.removeEntry?.(`${safeDraftFolder(key)}.timeline.json`).catch(() => {
            });
          }
        } catch {
        }
      }
      return ok;
    }
    async function putDraftAssets(key, assetsMap) {
      const draftsRoot = await getWritableDraftsRoot();
      if (!draftsRoot) return false;
      try {
        const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(key), { create: true });
        for (const rel of Object.keys(assetsMap)) {
          if (!hasOwn(assetsMap, rel) || !isSafeRelativePath(rel)) continue;
          const bytes = assetsMap[rel];
          if (bytes) {
            await writeFileAtRelPath(subDir, rel, bytes);
          }
        }
        return true;
      } catch {
        return false;
      }
    }
    async function getDraftAssets(key) {
      const out = {};
      const draftsRoot = await getReadableDraftsRoot();
      if (!draftsRoot) return out;
      try {
        const subDir = await draftsRoot.getDirectoryHandle(safeDraftFolder(key), { create: false });
        const assetsDir = await subDir.getDirectoryHandle("assets", { create: false });
        if (typeof assetsDir.entries !== "function") return out;
        for await (const [name, entry] of assetsDir.entries()) {
          if (typeof entry.getFile !== "function") continue;
          const file = await entry.getFile();
          out[`assets/${name}`] = new Uint8Array(await file.arrayBuffer());
        }
      } catch {
      }
      return out;
    }
    return {
      available: () => isIndexedDbAvailable() || getRootDir() !== null,
      get muted() {
        return isMuted();
      },
      setMuted,
      newKey: newDraftKey,
      put,
      get: get2,
      list: list2,
      remove,
      clearAll,
      putBackup,
      getBackup,
      clearBackup,
      putDraftAssets,
      getDraftAssets
    };
  }
  var draftDb = createDraftDb();

  // src/platform/project-registry.ts
  var PROJECTS_REGISTRY_SCHEMA_VERSION = 1;
  var DB_NAME3 = "timeline-edit-project-registry";
  var DB_VERSION3 = 1;
  var STORE_ENTRIES = "entries";
  var STORE_HANDLES = "handles";
  var memEntries = /* @__PURE__ */ new Map();
  var memHandles2 = /* @__PURE__ */ new Map();
  var dbPromise2 = null;
  function hasIndexedDb2() {
    try {
      return typeof globalThis.indexedDB !== "undefined" && globalThis.indexedDB !== null;
    } catch {
      return false;
    }
  }
  function openDb2() {
    if (dbPromise2) return dbPromise2;
    dbPromise2 = new Promise((resolve, reject) => {
      if (!hasIndexedDb2()) {
        reject(new Error("IndexedDB 不可用"));
        return;
      }
      let req;
      try {
        req = indexedDB.open(DB_NAME3, DB_VERSION3);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
          db.createObjectStore(STORE_ENTRIES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_HANDLES)) {
          db.createObjectStore(STORE_HANDLES, { keyPath: "id" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dbPromise2 = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
          }
          dbPromise2 = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise2 = null;
        reject(req.error ?? new Error("打开项目注册表缓存失败"));
      };
    });
    return dbPromise2;
  }
  function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const r = raw;
    const id = typeof r.id === "string" && r.id.trim() ? r.id.trim() : "";
    const folderName = typeof r.folderName === "string" ? r.folderName.trim() : "";
    if (!id || !folderName) return null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updatedAt = typeof r.updatedAt === "string" && r.updatedAt ? r.updatedAt : now;
    const entry = {
      id,
      title: typeof r.title === "string" && r.title.trim() ? r.title.trim() : folderName,
      folderName,
      pageCount: typeof r.pageCount === "number" && Number.isFinite(r.pageCount) ? Math.max(0, Math.round(r.pageCount)) : 0,
      nodeCount: typeof r.nodeCount === "number" && Number.isFinite(r.nodeCount) ? Math.max(0, Math.round(r.nodeCount)) : 0,
      createdAt: typeof r.createdAt === "string" && r.createdAt ? r.createdAt : updatedAt,
      updatedAt,
      lastOpenedAt: typeof r.lastOpenedAt === "string" && r.lastOpenedAt ? r.lastOpenedAt : updatedAt
    };
    if (typeof r.diskPath === "string" && r.diskPath.trim()) {
      entry.diskPath = r.diskPath.trim();
    }
    return entry;
  }
  function sortEntries(entries) {
    return [...entries].sort((a, b) => {
      const ta = a.lastOpenedAt || a.updatedAt || "";
      const tb = b.lastOpenedAt || b.updatedAt || "";
      return tb.localeCompare(ta);
    });
  }
  async function idbGetAllEntries() {
    if (!hasIndexedDb2()) return Array.from(memEntries.values());
    try {
      const db = await openDb2();
      const list2 = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ENTRIES, "readonly");
        const req = tx.objectStore(STORE_ENTRIES).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error ?? new Error("读取项目列表缓存失败"));
      });
      const out = [];
      for (const raw of list2) {
        const entry = normalizeEntry(raw);
        if (entry) {
          memEntries.set(entry.id, entry);
          out.push(entry);
        }
      }
      return out;
    } catch {
      return Array.from(memEntries.values());
    }
  }
  async function idbPutEntry(entry) {
    memEntries.set(entry.id, entry);
    if (!hasIndexedDb2()) return;
    try {
      const db = await openDb2();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ENTRIES, "readwrite");
        tx.objectStore(STORE_ENTRIES).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("写入项目列表缓存失败"));
      });
    } catch {
    }
  }
  async function idbDeleteEntry(id) {
    memEntries.delete(id);
    memHandles2.delete(id);
    if (!hasIndexedDb2()) return;
    try {
      const db = await openDb2();
      await new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_ENTRIES, STORE_HANDLES], "readwrite");
        tx.objectStore(STORE_ENTRIES).delete(id);
        tx.objectStore(STORE_HANDLES).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("删除项目列表缓存失败"));
      });
    } catch {
    }
  }
  async function idbPutHandle(id, handle) {
    memHandles2.set(id, handle);
    if (!hasIndexedDb2()) return;
    try {
      const db = await openDb2();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_HANDLES, "readwrite");
        tx.objectStore(STORE_HANDLES).put({ id, handle });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("保存项目目录句柄失败"));
      });
    } catch {
    }
  }
  async function idbGetHandle(id) {
    const cached = memHandles2.get(id);
    if (cached) return cached;
    if (!hasIndexedDb2()) return null;
    try {
      const db = await openDb2();
      const record = await new Promise(
        (resolve, reject) => {
          const tx = db.transaction(STORE_HANDLES, "readonly");
          const req = tx.objectStore(STORE_HANDLES).get(id);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error("读取项目目录句柄失败"));
        }
      );
      const handle = record?.handle ?? null;
      if (handle) memHandles2.set(id, handle);
      return handle;
    } catch {
      return null;
    }
  }
  function createProjectRegistry(opts) {
    const getRootDir = opts?.getRootDir ?? (() => null);
    async function readRootFile() {
      const root = getRootDir();
      if (!root) return null;
      const ok = await ensureDirPermission(root, "read");
      if (!ok) return null;
      try {
        const bytes = await readFileAtRelPath(root, PROJECTS_REGISTRY_FILE);
        const parsed = JSON.parse(new TextDecoder("utf-8").decode(bytes));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
        const rawList = parsed.projects;
        if (!Array.isArray(rawList)) return [];
        const out = [];
        for (const item of rawList) {
          const entry = normalizeEntry(item);
          if (entry) out.push(entry);
        }
        return out;
      } catch {
        return null;
      }
    }
    async function writeRootFile(entries) {
      const root = getRootDir();
      if (!root) return false;
      const ok = await ensureDirPermission(root, "readwrite");
      if (!ok) return false;
      try {
        const payload = {
          schemaVersion: PROJECTS_REGISTRY_SCHEMA_VERSION,
          projects: sortEntries(entries)
        };
        const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
        await writeFileAtRelPath(root, PROJECTS_REGISTRY_FILE, bytes);
        return true;
      } catch {
        return false;
      }
    }
    function mergeEntries(base, incoming) {
      const map = /* @__PURE__ */ new Map();
      for (const e of base) map.set(e.id, e);
      for (const e of incoming) {
        const prev = map.get(e.id);
        if (!prev || (e.lastOpenedAt || e.updatedAt) >= (prev.lastOpenedAt || prev.updatedAt)) {
          map.set(e.id, e);
        }
      }
      return sortEntries(Array.from(map.values()));
    }
    async function syncFromRoot() {
      const cached = await idbGetAllEntries();
      const fromRoot = await readRootFile();
      if (!fromRoot) return sortEntries(cached);
      const merged = mergeEntries(cached, fromRoot);
      for (const entry of merged) {
        await idbPutEntry(entry);
      }
      if (merged.length !== fromRoot.length) {
        await writeRootFile(merged);
      }
      return merged;
    }
    async function list2() {
      return await syncFromRoot();
    }
    async function getHandle(id) {
      return await idbGetHandle(id);
    }
    async function upsert(project, dirHandle, upsertOpts) {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const folderName = dirHandle.name || project.meta.title || "未命名项目";
      const id = upsertOpts?.id || `prj_${folderName}`;
      const existingList = await idbGetAllEntries();
      const existing = existingList.find((item) => item.id === id) ?? null;
      const entry = {
        id,
        title: project.meta.title || folderName,
        folderName,
        pageCount: project.pages.length,
        nodeCount: Object.keys(project.nodes).length,
        createdAt: project.meta.createdAt || existing?.createdAt || now,
        updatedAt: project.meta.updatedAt || now,
        lastOpenedAt: upsertOpts?.lastOpenedAt || now
      };
      const diskPath = upsertOpts?.diskPath ?? existing?.diskPath;
      if (diskPath) entry.diskPath = diskPath;
      await idbPutEntry(entry);
      await idbPutHandle(id, dirHandle);
      const next = mergeEntries(existingList, [entry]);
      await writeRootFile(next);
      return entry;
    }
    async function remove(id) {
      await idbDeleteEntry(id);
      const remaining = sortEntries(await idbGetAllEntries());
      await writeRootFile(remaining);
      return true;
    }
    async function findByFolderName(folderName) {
      const all = await list2();
      return all.find((e) => e.folderName === folderName) ?? null;
    }
    return {
      list: list2,
      getHandle,
      upsert,
      remove,
      syncFromRoot,
      findByFolderName
    };
  }

  // src/ui/features/drafts/draft-list-modal.ts
  function statusOf(rec, isCurrent) {
    if (isCurrent) {
      return rec.manual && !rec.dirty ? "当前 · 已保存草稿" : "当前 · 有未保存的改动";
    }
    if (rec.manual) {
      return rec.dirty ? "有未保存的改动" : "已保存草稿";
    }
    return "自动草稿（临时）";
  }
  function renderBackupBar(backup, onRestoreBackup) {
    return h("div", { class: "draft-backup", "data-role": "writeback-backup" }, [
      h(
        "span",
        { class: "draft-backup-text" },
        `上次写回本地前的备份：${backup.fileName || "本地项目"} · ${formatTime(backup.at, true)}`
      ),
      h(
        "button",
        {
          class: "btn btn-small",
          type: "button",
          "data-action": "restore-backup",
          title: "把本地 timeline.json 还原为上次写回前的内容，并恢复当时的草稿记录",
          onclick: onRestoreBackup
        },
        "恢复备份"
      )
    ]);
  }
  function createDraftListModal(session) {
    const { db, dialog, merge } = session;
    let listBox = null;
    let closeActive = null;
    let renderSeq = 0;
    async function renderList(box) {
      const body = box.querySelector(".drafts-body");
      if (!body) return;
      const seq = ++renderSeq;
      const [records, backup] = await Promise.all([db.list(), db.getBackup()]);
      if (!document.body.contains(box) || seq !== renderSeq) return;
      clear(body);
      const backupHandler = () => {
        const target = backup ? { key: backup.key, expectedAt: backup.at } : void 0;
        void merge.restoreLatestBackup(target).then((ok) => {
          if (ok && document.body.contains(box)) {
            void renderList(box);
          }
        });
      };
      if (records.length === 0) {
        body.appendChild(
          h(
            "div",
            { class: "drafts-empty" },
            "还没有保存过草稿。点「保存当前为草稿」把现在的项目存进这里；改动后也会自动留一份临时草稿，用来在崩溃或误关页面后恢复。"
          )
        );
        if (backup) {
          body.appendChild(renderBackupBar(backup, backupHandler));
        }
        return;
      }
      const list2 = h("ul", { class: "drafts-list" });
      for (const rec of records) {
        const isCurrent = rec.key === session.currentKey;
        const title = rec.title || "未命名项目";
        const metaParts = [`最后修改 ${formatTime(rec.updatedAt, true)}`];
        if (rec.manual && rec.savedAt) {
          const kindText = rec.savedKind === "file" ? "上次存为文件 " : "上次存为草稿 ";
          metaParts.push(`${kindText}${formatTime(rec.savedAt, true)}`);
        }
        if (rec.fileName) {
          metaParts.push(`${rec.fileHandle ? "本地文件 " : ""}${rec.fileName}`);
        }
        const restoreBtn = h(
          "button",
          {
            class: "btn btn-small",
            type: "button",
            disabled: isCurrent,
            title: isCurrent ? "当前正在编辑这份草稿" : "恢复这份草稿到编辑区",
            onclick: () => {
              void handleRestore(rec, box);
            }
          },
          "恢复"
        );
        const deleteBtn = h(
          "button",
          {
            class: "btn btn-small btn-danger",
            type: "button",
            onclick: () => {
              void handleDelete(rec, box);
            }
          },
          "删除"
        );
        list2.appendChild(
          h(
            "li",
            {
              class: `draft-item${isCurrent ? " is-current" : ""}` + (rec.manual ? " is-manual" : " is-temp"),
              "data-draft-key": rec.key
            },
            [
              h("div", { class: "draft-main" }, [
                h("div", { class: "draft-head" }, [
                  h("span", { class: "draft-title" }, title),
                  h(
                    "span",
                    { class: `draft-badge${rec.manual ? " is-manual" : " is-temp"}` },
                    statusOf(rec, isCurrent)
                  )
                ]),
                h("div", { class: "draft-meta" }, metaParts.join(" · "))
              ]),
              h("div", { class: "draft-actions" }, [restoreBtn, deleteBtn])
            ]
          )
        );
      }
      body.appendChild(list2);
      body.appendChild(
        h(
          "p",
          { class: "dialog-hint drafts-foot" },
          "草稿只存文字和结构，优先保存在应用根目录 drafts/ 文件夹（未绑定根目录时暂存浏览器）；恢复后缺失的素材需要重新关联。"
        )
      );
      if (backup) {
        body.appendChild(renderBackupBar(backup, backupHandler));
      }
    }
    function refreshList(statusMessage) {
      if (!listBox || !document.body.contains(listBox)) return;
      if (statusMessage !== void 0) {
        const status = listBox.querySelector(".drafts-status");
        if (status) status.textContent = statusMessage;
      }
      void renderList(listBox);
    }
    async function handleRestore(rec, box) {
      const ok = await session.restore(rec);
      if (!ok) return;
      if (document.body.contains(box) && closeActive) {
        closeActive("restored");
      } else if (document.body.contains(box)) {
        void renderList(box);
      }
    }
    async function handleDelete(rec, box) {
      const isCurrent = rec.key === session.currentKey;
      const title = rec.title || "未命名项目";
      const detail = h("div", { class: "drafts-confirm-detail" }, [
        h("p", { class: "dialog-text" }, `「${title}」的草稿会被永久删除，无法恢复。`),
        h(
          "p",
          { class: "dialog-hint" },
          isCurrent ? "这是当前正在编辑的草稿：编辑区里的内容不会丢，但会变成「尚未保存」；在你继续修改之前，不会自动重新生成草稿。" : "其它草稿和当前编辑区的内容不受影响。"
        )
      ]);
      const confirmed = await dialog.open({
        title: "删除这份草稿？",
        content: detail,
        actions: [
          { label: "取消", value: false },
          { label: "删除草稿", value: true, danger: true }
        ],
        dismissValue: false
      });
      if (!confirmed) return;
      await session.remove(rec);
      if (document.body.contains(box)) {
        const closeBtn = box.querySelector(".dialog-actions .btn");
        if (closeBtn) {
          try {
            closeBtn.focus();
          } catch {
          }
        }
        void renderList(box);
      }
    }
    async function openDraftsModal() {
      if (listBox) return null;
      const content = h("div", { class: "drafts-wrap" }, [
        h("div", { class: "drafts-top" }, [
          h(
            "p",
            { class: "dialog-hint drafts-lead" },
            "草稿优先保存在应用根目录 drafts/ 文件夹中（未绑定根目录时暂存浏览器），不生成 zip 文件。主动保存后它会一直留着，直到你删除它。"
          ),
          h(
            "button",
            {
              class: "btn btn-primary",
              type: "button",
              "data-action": "save-draft",
              title: "把当前项目立刻存成草稿（不打包、不下载）",
              onclick: () => {
                void session.saveManual();
              }
            },
            "保存当前为草稿"
          )
        ]),
        h("div", { class: "drafts-status", role: "status", "aria-live": "polite" }),
        h("div", { class: "drafts-body" }, "正在读取草稿…")
      ]);
      const unsubscribeSaved = session.onManualSaved((record) => {
        refreshList(`草稿已保存于 ${formatTime(record.savedAt)}`);
      });
      try {
        return await dialog.open({
          title: "草稿",
          className: "dialog-drafts",
          wide: true,
          content,
          actions: [{ label: "关闭", value: null }],
          dismissValue: null,
          onOpen: (box, close) => {
            listBox = box;
            closeActive = close;
            void renderList(box);
          }
        });
      } finally {
        unsubscribeSaved();
        listBox = null;
        closeActive = null;
      }
    }
    return {
      openDraftsModal,
      refreshList
    };
  }

  // src/ui/features/drafts/draft-merge-modal.ts
  function nowIso() {
    return (/* @__PURE__ */ new Date()).toISOString();
  }
  function errorName(err) {
    if (err && typeof err === "object" && "name" in err) {
      const n = err.name;
      return typeof n === "string" ? n : "";
    }
    return "";
  }
  function errorMessage(err) {
    if (err instanceof Error) return err.message;
    return String(err ?? "未知错误");
  }
  function isAbortError(err) {
    return errorName(err) === "AbortError";
  }
  function parseProject(json) {
    if (!json) return null;
    try {
      return normalizeProject(JSON.parse(json)).project;
    } catch {
      return null;
    }
  }
  function reasonText(reason, err) {
    if (reason === "denied") {
      return "没有读取本地项目文件夹的权限。可能是在授权框里点了拒绝，或浏览器要求重新确认。";
    }
    if (reason === "missing") {
      return "找不到本地项目文件夹或其中的 timeline.json：它可能已被移动、改名或删除。";
    }
    if (reason === "invalid") {
      return `本地项目无法解析：${err ? errorMessage(err) : "不是有效的时间轴项目文件夹"}`;
    }
    return `读取本地项目失败：${err ? errorMessage(err) : "未知错误"}`;
  }
  function restoreEmbeddedAssets(assets, project, assetBytes) {
    let restored = 0;
    for (const id of Object.keys(project.assets)) {
      if (!hasOwn(project.assets, id)) continue;
      const asset = project.assets[id];
      if (!asset || asset.mode !== "embed") continue;
      const data = hasOwn(assetBytes, id) ? assetBytes[id] : void 0;
      if (data) {
        assets.adopt(id, data, asset.mime);
        restored++;
      }
    }
    return restored;
  }
  function collectExtraEmbedBytes(merged, localAssetBytes, runtimeAssets) {
    const extraBytes = {};
    for (const id of Object.keys(merged.assets)) {
      if (!hasOwn(merged.assets, id)) continue;
      const asset = merged.assets[id];
      if (!asset || asset.mode !== "embed") continue;
      const bytes = (hasOwn(localAssetBytes, id) ? localAssetBytes[id] : void 0) ?? runtimeAssets?.bytesOf(id) ?? null;
      if (bytes) {
        setOwn(extraBytes, id, bytes);
      }
    }
    return extraBytes;
  }
  function renderValueNode(value) {
    if (value === void 0 || value === null) {
      return h("span", { class: "merge-empty" }, "（无）");
    }
    if (typeof value === "string") {
      if (!value) return h("span", { class: "merge-empty" }, "（空）");
      return h("pre", { class: "merge-value" }, value);
    }
    if (typeof value === "boolean") {
      return h("span", { class: "merge-value" }, value ? "是" : "否");
    }
    return h("pre", { class: "merge-value" }, JSON.stringify(value, null, 2));
  }
  function renderDiffColumns(localText, draftText) {
    const diff = lineDiff2(localText, draftText);
    const build = (side) => {
      const lines = [];
      for (const item of diff) {
        if (side === "local" && item.type === "add") continue;
        if (side === "draft" && item.type === "del") continue;
        const cls = item.type === "del" ? "merge-diff-line is-del" : item.type === "add" ? "merge-diff-line is-add" : "merge-diff-line";
        lines.push(h("div", { class: cls }, item.text === "" ? " " : item.text));
      }
      return h("div", { class: "merge-diff" }, lines);
    };
    return [build("local"), build("draft")];
  }
  function createChoiceCard(name, value, labelText, body, onSelect) {
    const radio = h("input", {
      type: "radio",
      name,
      value,
      checked: false,
      onchange: () => {
        if (radio.checked) onSelect();
      }
    });
    const card = h(
      "label",
      {
        class: "merge-side",
        "data-side": value
      },
      [h("div", { class: "merge-side-head" }, [radio, h("span", null, labelText)]), body]
    );
    return { card, radio };
  }
  function createDraftMergeModal(opts) {
    const { db, fsio, dialog, toast, assets: runtimeAssets, isDirty, confirmDiscard, onApplyRecord } = opts;
    let lastSkipped = 0;
    let lastWarnings = [];
    async function readLocal(handle) {
      const ok = await ensureDirPermission(handle, "read");
      if (!ok) return { ok: false, reason: "denied" };
      try {
        const info = await fsio.readDirectory(handle);
        return { ok: true, info };
      } catch (err) {
        const name = errorName(err);
        let reason = name === "NotFoundError" ? "missing" : "invalid";
        if (name === "NotReadableError" || name === "SecurityError") {
          reason = "unreadable";
        }
        return { ok: false, reason, error: err };
      }
    }
    async function chooseLocalDirectory() {
      if (fsio.pickProjectDirectory) {
        return await fsio.pickProjectDirectory();
      }
      const picker = globalThis.showDirectoryPicker;
      if (typeof picker !== "function") {
        throw new Error("当前浏览器不支持目录句柄，无法重新选择本地项目文件夹");
      }
      return await picker({
        id: PICKER_ID_PROJECT,
        mode: "readwrite"
      });
    }
    function askUnavailable(record, reason, err) {
      return dialog.open({
        title: "无法读取本地项目",
        content: [
          h(
            "p",
            { class: "dialog-text" },
            `草稿「${record.title || "未命名项目"}」记录了本地项目位置${record.fileName ? `（${record.fileName}）` : ""}，但${reasonText(reason, err)}`
          ),
          h(
            "p",
            { class: "dialog-hint" },
            "可以重新选择本地项目文件夹再比较；也可以只恢复草稿内容（不改本地文件夹，缺失的素材需要重新关联）。"
          )
        ],
        actions: [
          { label: "取消", value: "cancel" },
          { label: "仅恢复草稿", value: "draft" },
          { label: "重新选择项目文件夹", value: "reselect", primary: true }
        ],
        dismissValue: "cancel"
      });
    }
    async function openMergeDialog(record, info, draftProject, baseProject, initial) {
      const conflicts = initial.conflicts;
      const changes = initial.changes;
      const choices = {};
      const radioPrefix = `merge-choice-${Date.now()}`;
      const hint = h("p", { class: "merge-warning", role: "status" }, "");
      const conflictCards = /* @__PURE__ */ new Map();
      let mergeBtn = null;
      const unresolvedCount = () => {
        let count = 0;
        for (const c of conflicts) {
          if (!hasOwn(choices, c.id)) count++;
        }
        return count;
      };
      const refreshButtons = () => {
        if (!mergeBtn) return;
        const n = unresolvedCount();
        mergeBtn.textContent = n > 0 ? `合并（还有 ${n} 项待选择）` : "合并并写回本地";
        mergeBtn.classList.toggle("is-waiting", n > 0);
      };
      const setAll = (side) => {
        for (const c of conflicts) {
          setOwn(choices, c.id, side);
          const entry = conflictCards.get(c.id);
          if (entry) {
            entry.localRadio.checked = side === "local";
            entry.draftRadio.checked = side === "draft";
          }
        }
        refreshButtons();
      };
      const content = h("div", { class: "merge-wrap" }, [
        h(
          "p",
          { class: "dialog-text merge-lead" },
          "本地项目与草稿不一致。请选择怎样处理：合并会自动采用只有一边改过的内容，冲突逐项由你决定；也可以直接用草稿完全覆盖本地。"
        ),
        h("div", { class: "merge-meta" }, [
          h("span", null, `本地项目：${info.name || "本地项目"}`),
          h("span", null, `草稿：${record.title || draftProject.meta.title || "未命名项目"}`),
          h("span", null, `冲突 ${conflicts.length} 项 · 自动合并 ${changes.length} 处`)
        ])
      ]);
      if (initial.warnings.length > 0) {
        content.appendChild(
          h(
            "div",
            { class: "merge-warning is-visible", role: "status", "data-role": "merge-warnings" },
            initial.warnings.join("；")
          )
        );
      }
      if (conflicts.length > 0) {
        content.appendChild(h("div", { class: "merge-section-title" }, "需要你决定的冲突"));
        content.appendChild(
          h("div", { class: "merge-bulk" }, [
            h("span", { class: "merge-bulk-label" }, "批量选择："),
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                "data-action": "all-local",
                onclick: () => setAll("local")
              },
              "全部用本地"
            ),
            h(
              "button",
              {
                class: "btn btn-small",
                type: "button",
                "data-action": "all-draft",
                onclick: () => setAll("draft")
              },
              "全部用草稿"
            )
          ])
        );
        for (const c of conflicts) {
          const name = `${radioPrefix}-${c.id}`;
          const onPick = (side) => {
            setOwn(choices, c.id, side);
            hint.classList.remove("is-visible");
            refreshButtons();
          };
          let localBody;
          let draftBody;
          let baseHint = null;
          if (c.kind === "field") {
            if (typeof c.local === "string" && typeof c.draft === "string") {
              [localBody, draftBody] = renderDiffColumns(c.local, c.draft);
            } else {
              localBody = renderValueNode(c.local);
              draftBody = renderValueNode(c.draft);
            }
            if (baseProject && c.base !== void 0 && c.base !== "") {
              baseHint = h("div", { class: "merge-base" }, [
                h("span", { class: "merge-base-label" }, "共同起点："),
                typeof c.base === "string" ? c.base : JSON.stringify(c.base)
              ]);
            }
          } else if (c.kind === "delete") {
            localBody = h(
              "div",
              { class: "merge-value" },
              c.localExists ? `保留「${c.localName}」（有修改）` : "已删除"
            );
            draftBody = h(
              "div",
              { class: "merge-value" },
              c.draftExists ? `保留「${c.draftName}」（有修改）` : "已删除"
            );
          } else if (c.kind === "placement") {
            localBody = h("div", { class: "merge-value" }, `移动到「${c.localName}」`);
            draftBody = h("div", { class: "merge-value" }, `移动到「${c.draftName}」`);
          } else {
            localBody = h("div", { class: "merge-value" }, c.localNames.join(" → ") || "（空）");
            draftBody = h("div", { class: "merge-value" }, c.draftNames.join(" → ") || "（空）");
          }
          const localCard = createChoiceCard(
            name,
            "local",
            "保留本地",
            localBody,
            () => onPick("local")
          );
          const draftCard = createChoiceCard(
            name,
            "draft",
            "保留草稿",
            draftBody,
            () => onPick("draft")
          );
          conflictCards.set(c.id, {
            localRadio: localCard.radio,
            draftRadio: draftCard.radio
          });
          const item = h("div", { class: "merge-conflict", "data-conflict-id": c.id }, [
            h("div", { class: "merge-conflict-head" }, [
              h("span", { class: "merge-conflict-label" }, c.label)
            ]),
            baseHint,
            h("div", { class: "merge-sides" }, [localCard.card, draftCard.card])
          ]);
          content.appendChild(item);
        }
      }
      if (changes.length > 0) {
        content.appendChild(
          h("div", { class: "merge-section-title" }, `自动合并的改动（${changes.length} 处）`)
        );
        const list2 = h("ul", { class: "merge-changes" });
        for (const ch of changes.slice(0, 60)) {
          const tag2 = ch.source === "local" ? "本地" : ch.source === "draft" ? "草稿" : "双方一致";
          list2.appendChild(
            h("li", { class: "merge-change-item" }, [
              h("span", { class: `merge-badge is-${ch.source}` }, tag2),
              h("span", null, ch.label)
            ])
          );
        }
        if (changes.length > 60) {
          list2.appendChild(
            h("li", { class: "merge-change-item merge-more" }, `……其余 ${changes.length - 60} 处`)
          );
        }
        content.appendChild(list2);
      }
      content.appendChild(hint);
      const action = await dialog.open({
        title: "本地项目与草稿不一致",
        wide: true,
        content,
        actions: [
          { label: "取消", value: "cancel" },
          { label: "用草稿覆盖本地", value: "overwrite", danger: true },
          { label: "合并并写回本地", value: "merge", primary: true }
        ],
        dismissValue: "cancel",
        onOpen: (box) => {
          mergeBtn = box.querySelector(".btn-primary");
          refreshButtons();
        },
        onAction: (val) => {
          if (val === "merge" && unresolvedCount() > 0) {
            hint.textContent = `还有 ${unresolvedCount()} 项冲突没有选择，请先逐项决定或点击上方批量按钮。`;
            hint.classList.add("is-visible");
            return false;
          }
          return true;
        }
      });
      if (action === "merge") return { action: "merge", choices };
      if (action === "overwrite") return { action: "overwrite", choices };
      return null;
    }
    async function prepare(record, overrideHandle) {
      const draftProject = parseProject(record.json);
      if (!draftProject) {
        return { record, mode: "draft" };
      }
      const handle = overrideHandle ?? record.fileHandle;
      if (!handle) {
        return { record, mode: "draft" };
      }
      const res = await readLocal(handle);
      if (!res.ok) {
        const choice = await askUnavailable(record, res.reason, res.error);
        if (choice === "draft") {
          return { record, mode: "draft" };
        }
        if (choice === "reselect") {
          try {
            const nextHandle = await chooseLocalDirectory();
            if (!nextHandle) return null;
            return await prepare(record, nextHandle);
          } catch (err) {
            if (!isAbortError(err)) {
              toast.show(`选择本地项目文件夹失败：${errorMessage(err)}`, { kind: "warn" });
            }
            return null;
          }
        }
        return null;
      }
      const info = res.info;
      const localProject = info.project;
      const baseProject = parseProject(record.baseJson);
      if (eqProject(localProject, draftProject)) {
        const now = nowIso();
        const same = {
          ...record,
          fileHandle: handle,
          fileName: info.name || handle.name || record.fileName,
          baseJson: JSON.stringify(localProject),
          baseAt: now,
          json: JSON.stringify(localProject, null, 2),
          title: localProject.meta.title || record.title,
          dirty: false,
          manual: true,
          savedKind: "file",
          savedAt: record.savedAt || now
        };
        await db.put(same);
        return {
          record: same,
          mode: "same",
          handle,
          assetBytes: info.assetBytes,
          restoreAssets: true,
          clean: true,
          savedKind: "file",
          savedAt: same.savedAt
        };
      }
      const initial = mergeProjects(baseProject, localProject, draftProject, {});
      const outcome = await openMergeDialog(record, info, draftProject, baseProject, initial);
      if (!outcome) return null;
      const mergedResult = outcome.action === "overwrite" ? { project: structuredClone(draftProject), warnings: [] } : mergeProjects(baseProject, localProject, draftProject, outcome.choices);
      const merged = mergedResult.project;
      const finalWarnings = mergedResult.warnings;
      const extraBytes = collectExtraEmbedBytes(merged, info.assetBytes, runtimeAssets);
      const at = nowIso();
      const prev = { ...record };
      const resolvedFileName = info.name || handle.name || record.fileName;
      const slotKey = record.key && record.key.trim() ? record.key.trim() : "latest";
      const backupOk = await db.putBackup({
        at,
        fileName: resolvedFileName,
        handle,
        json: info.jsonText,
        previousRecord: prev,
        previousKey: slotKey
      });
      if (!backupOk) {
        await dialog.alert({
          title: "备份失败，已中止写回",
          message: "无法保存写回前备份，已中止写回以保护本地项目文件夹未被覆盖。请检查磁盘或浏览器存储空间后重试。"
        });
        return null;
      }
      let writeRes;
      try {
        writeRes = await fsio.writeProjectToDirectory(handle, merged, extraBytes);
      } catch (err) {
        toast.show(`写回本地失败：${errorMessage(err)}；本地项目未被修改`, { kind: "warn" });
        return null;
      }
      lastSkipped = writeRes.skipped ?? 0;
      lastWarnings = finalWarnings;
      const updated = {
        ...record,
        title: merged.meta.title || record.title,
        fileName: resolvedFileName,
        json: JSON.stringify(merged, null, 2),
        baseJson: JSON.stringify(merged),
        baseAt: at,
        updatedAt: at,
        savedAt: at,
        savedKind: "file",
        manual: true,
        dirty: false,
        fileHandle: handle
      };
      await db.put(updated);
      return {
        record: updated,
        mode: "written",
        handle,
        assetBytes: extraBytes,
        restoreAssets: true,
        clean: true,
        savedKind: "file",
        savedAt: at,
        backup: { key: slotKey, at },
        warnings: finalWarnings
      };
    }
    function afterWriteback(record, target) {
      const name = record.fileName || "本地项目";
      let msg = `已恢复草稿并写回本地「${name}」`;
      if (lastSkipped > 0) {
        msg += `；有 ${lastSkipped} 个嵌入素材在本地项目中没有内容，未能写入`;
      }
      if (lastWarnings.length > 0) {
        msg += `；${lastWarnings.join("；")}`;
      }
      const backupTarget = target ?? {
        key: record.key && record.key.trim() ? record.key.trim() : void 0,
        expectedAt: record.baseAt || void 0
      };
      const resolvedTarget = {
        key: backupTarget.key,
        expectedAt: backupTarget.expectedAt ?? backupTarget.at
      };
      toast.show(msg, {
        kind: lastSkipped > 0 || lastWarnings.length > 0 ? "warn" : "info",
        duration: WRITEBACK_TOAST_MS,
        action: {
          label: "撤销写回",
          onClick: () => {
            void restoreLatestBackup(resolvedTarget);
          }
        }
      });
    }
    async function restoreLatestBackup(target) {
      try {
        const backup = await db.getBackup(target?.key);
        if (!backup) {
          toast.show("没有可恢复的写回备份");
          return false;
        }
        const expectedAt = target?.expectedAt ?? target?.at;
        if (expectedAt && backup.at !== expectedAt) {
          toast.show("该写回备份已失效，未能恢复", { kind: "warn" });
          return false;
        }
        if (isDirty?.()) {
          const ok = confirmDiscard ? await confirmDiscard("恢复写回前备份") : await dialog.confirm({
            title: "放弃未保存的修改？",
            message: "当前项目有尚未保存的修改，恢复写回前备份将覆盖编辑区内容。确定继续吗？",
            okLabel: "放弃修改",
            cancelLabel: "返回",
            danger: true
          });
          if (!ok) return false;
        }
        let wrote = false;
        const handle = backup.handle;
        if (handle && typeof handle.getFileHandle === "function") {
          const permitted = await ensureDirPermission(handle, "readwrite");
          if (permitted) {
            try {
              const bytes = new TextEncoder().encode(backup.json);
              await writeFileAtRelPath(handle, PROJECT_FILE_NAME, bytes);
              wrote = true;
            } catch {
              wrote = false;
            }
          }
        }
        if (!wrote) {
          const bytes = new TextEncoder().encode(backup.json);
          fsio.downloadBytes(bytes, PROJECT_FILE_NAME, "application/json;charset=utf-8");
          toast.show("原本地项目文件夹已无法访问，已下载写回前 timeline.json 备份；草稿记录未改动", {
            kind: "warn"
          });
          return false;
        }
        const prev = backup.previousRecord;
        if (prev) {
          await db.put(prev);
        }
        await db.clearBackup(backup.key);
        if (prev && onApplyRecord) {
          onApplyRecord(prev, {
            handle: backup.handle ?? void 0,
            baseJson: backup.json || prev.baseJson || prev.json
          });
        }
        toast.show("已恢复写回前的本地 timeline.json 与草稿记录");
        return true;
      } catch (err) {
        toast.show(`恢复写回前备份失败：${errorMessage(err)}`, { kind: "warn" });
        return false;
      }
    }
    return {
      prepare,
      afterWriteback,
      restoreLatestBackup,
      undoBackup: restoreLatestBackup
    };
  }

  // src/ui/features/drafts/draft-session.ts
  function nowIso2() {
    return (/* @__PURE__ */ new Date()).toISOString();
  }
  function createDraftSession(opts) {
    const { store, db, fsio, assets, dialog, toast } = opts;
    const debounceMs = opts.debounceMs ?? DRAFT_DEBOUNCE_MS;
    let currentKey = null;
    let pending = false;
    let timer = null;
    let suppressAuto = false;
    let autoDraftNotifiedInSession = false;
    let hasUnboundAutoDraft = false;
    let writing = Promise.resolve();
    const isAutoSaveEnabled = () => opts.isAutoSaveEnabled?.() ?? true;
    const deletedKeys = /* @__PURE__ */ new Set();
    const savedListeners = /* @__PURE__ */ new Set();
    function applyRecord(record, applyOpts) {
      cancelPending();
      const parsed = JSON.parse(record.json);
      if (applyOpts?.restoreAssets && applyOpts.assetBytes) {
        assets.clear();
        restoreEmbeddedAssets(assets, parsed, applyOpts.assetBytes);
      }
      store.load(parsed, {
        unsaved: applyOpts?.clean ? false : record.dirty === true || !record.manual,
        savedAt: applyOpts?.savedAt ?? record.savedAt ?? "",
        savedKind: applyOpts?.savedKind ?? record.savedKind ?? ""
      });
      if (applyOpts?.handle) {
        fsio.adoptDirectory(
          applyOpts.handle,
          record.fileName,
          applyOpts.baseJson ?? (record.baseJson || record.json)
        );
      } else {
        fsio.adoptFileName(record.fileName || "");
      }
      currentKey = record.key;
      suppressAuto = false;
    }
    const merge = opts.merge ?? createDraftMergeModal({
      db,
      fsio,
      dialog,
      toast,
      assets,
      isDirty: () => store.isDirty(),
      confirmDiscard: (what) => dialog.confirm({
        title: "放弃未保存的修改？",
        message: `当前项目有尚未保存的修改，${what}会丢失这些修改。确定继续吗？`,
        okLabel: "放弃修改",
        cancelLabel: "返回",
        danger: true
      }),
      onApplyRecord: (prev, applyOpts) => {
        applyRecord(prev, applyOpts);
      }
    });
    function notifyManualSaved(record) {
      for (const fn of savedListeners) {
        try {
          fn(record);
        } catch (err) {
          console.error(err);
        }
      }
    }
    function enqueue(fn) {
      const task = writing.then(fn, fn);
      writing = task.then(
        () => void 0,
        () => void 0
      );
      return task;
    }
    function cancelPending() {
      pending = false;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }
    function writeInternal(writeOpts) {
      const manual = writeOpts?.manual === true;
      const snapRev = store.rev;
      const snapshot = {
        title: store.project.meta.title || "未命名项目",
        fileName: fsio.fileName || "",
        json: store.serialize(),
        fileHandle: fsio.handle || null,
        baseJson: fsio.baseJson || ""
      };
      const assignedNew = currentKey === null;
      const key = currentKey ?? db.newKey();
      if (assignedNew) currentKey = key;
      return enqueue(async () => {
        try {
          const old = await db.get(key);
          if (!manual && !old && deletedKeys.has(key)) {
            return { record: null, snapRev };
          }
          const now = nowIso2();
          const editedDuringWrite = manual && store.rev !== snapRev;
          const record = {
            key,
            title: snapshot.title,
            fileName: snapshot.fileName,
            json: snapshot.json,
            createdAt: old?.createdAt || now,
            updatedAt: now,
            savedAt: manual ? now : old?.savedAt || "",
            savedKind: manual ? "draft" : old?.savedKind || "",
            manual: manual || Boolean(old?.manual),
            dirty: !manual || editedDuringWrite,
            // 恢复草稿时若本地暂不可访问、用户选择仅恢复草稿，仍保留它原来的本地关联
            fileHandle: snapshot.fileHandle || old?.fileHandle || null,
            baseJson: snapshot.fileHandle ? snapshot.baseJson || old?.baseJson || "" : old?.baseJson || "",
            baseAt: old?.baseAt || ""
          };
          if (manual) {
            deletedKeys.delete(key);
          }
          const ok = await db.put(record);
          if (!ok) {
            if (assignedNew && currentKey === key) {
              currentKey = null;
            }
            return { record: null, snapRev };
          }
          if (manual && store.rev !== snapRev && !record.dirty) {
            record.dirty = true;
            await db.put(record);
          }
          if (!manual) {
            hasUnboundAutoDraft = !record.manual;
            const first = !autoDraftNotifiedInSession;
            if (first) autoDraftNotifiedInSession = true;
            opts.onAutoDraftWritten?.(record, first);
          }
          return { record, snapRev };
        } catch (err) {
          console.warn("写草稿失败：", err instanceof Error ? err.message : String(err));
          if (assignedNew && currentKey === key) {
            currentKey = null;
          }
          return { record: null, snapRev };
        }
      });
    }
    function write(writeOpts) {
      return writeInternal(writeOpts).then((res) => res.record);
    }
    function flush() {
      if (!isAutoSaveEnabled()) return Promise.resolve(null);
      if (!pending) return Promise.resolve(null);
      cancelPending();
      if (suppressAuto || !store.isDirty()) return Promise.resolve(null);
      return write({ manual: false });
    }
    function schedule() {
      if (!isAutoSaveEnabled()) return;
      if (suppressAuto) suppressAuto = false;
      pending = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        void flush();
      }, debounceMs);
    }
    async function saveManual() {
      cancelPending();
      const { record, snapRev } = await writeInternal({ manual: true });
      if (!record) {
        toast.show("草稿保存失败：浏览器本地存储不可用", { kind: "warn" });
        return null;
      }
      store.markSaved("draft", record.savedAt, snapRev);
      suppressAuto = false;
      hasUnboundAutoDraft = false;
      if (store.rev !== snapRev) {
        schedule();
      }
      toast.show(`草稿已保存于 ${formatTime(record.savedAt)}`);
      notifyManualSaved(record);
      return record;
    }
    async function currentIsTemp() {
      if (!currentKey) return false;
      const rec = await db.get(currentKey);
      return Boolean(rec && !rec.manual);
    }
    function dropTemp() {
      cancelPending();
      const key = currentKey;
      if (!key) return Promise.resolve(false);
      return enqueue(async () => {
        try {
          const rec = await db.get(key);
          if (!rec || rec.manual) return false;
          await db.remove(key);
          const left = await db.get(key);
          if (left) {
            await db.remove(key);
          }
          hasUnboundAutoDraft = false;
          autoDraftNotifiedInSession = false;
          return true;
        } catch {
          return false;
        }
      });
    }
    function afterFileSave(savedAtRev) {
      const initialHasNewEdits = savedAtRev !== void 0 ? store.rev !== savedAtRev : store.isDirty();
      if (!initialHasNewEdits) {
        cancelPending();
      }
      const key = currentKey;
      if (!key) {
        if (initialHasNewEdits) schedule();
        return Promise.resolve();
      }
      return enqueue(async () => {
        try {
          const rec = await db.get(key);
          const hasNewEdits = savedAtRev !== void 0 ? store.rev !== savedAtRev : store.isDirty();
          if (!rec || !rec.manual) {
            if (hasNewEdits) {
              schedule();
              return;
            }
            await db.remove(key);
            if (currentKey === key) currentKey = null;
            hasUnboundAutoDraft = false;
            autoDraftNotifiedInSession = false;
            return;
          }
          const now = nowIso2();
          const updated = {
            ...rec,
            savedKind: "file",
            savedAt: store.lastSavedAt || now,
            updatedAt: now,
            dirty: hasNewEdits,
            fileName: fsio.fileName || rec.fileName,
            title: hasNewEdits ? rec.title : store.project.meta.title || rec.title,
            json: hasNewEdits ? rec.json : store.serialize(),
            fileHandle: fsio.handle || null,
            baseJson: fsio.handle ? fsio.baseJson || "" : "",
            baseAt: fsio.handle ? now : ""
          };
          await db.put(updated);
          if (hasNewEdits) {
            schedule();
          }
        } catch {
        }
      });
    }
    function abandonCurrent() {
      const p = dropTemp();
      currentKey = null;
      suppressAuto = false;
      hasUnboundAutoDraft = false;
      autoDraftNotifiedInSession = false;
      return p;
    }
    function resetSession() {
      cancelPending();
      currentKey = null;
      suppressAuto = false;
      hasUnboundAutoDraft = false;
      autoDraftNotifiedInSession = false;
    }
    function settled() {
      cancelPending();
      const key = currentKey;
      if (!key) return Promise.resolve(null);
      const snapshot = {
        title: store.project.meta.title || "未命名项目",
        fileName: fsio.fileName || "",
        json: store.serialize(),
        fileHandle: fsio.handle || null,
        baseJson: fsio.baseJson || ""
      };
      return enqueue(async () => {
        try {
          const old = await db.get(key);
          if (!old || !old.manual) {
            await db.remove(key);
            if (currentKey === key) currentKey = null;
            return null;
          }
          const now = nowIso2();
          const updated = {
            ...old,
            title: snapshot.title,
            fileName: snapshot.fileName,
            json: snapshot.json,
            fileHandle: snapshot.fileHandle || old.fileHandle,
            baseJson: snapshot.fileHandle ? snapshot.baseJson : old.baseJson,
            baseAt: snapshot.fileHandle ? now : old.baseAt,
            updatedAt: now,
            dirty: false
          };
          const ok = await db.put(updated);
          return ok ? updated : null;
        } catch {
          return null;
        }
      });
    }
    async function applyWithFeedback(record) {
      try {
        const prep = record.fileHandle ? await merge.prepare(record) : { record, mode: "draft" };
        if (!prep) return false;
        const rec = prep.record || record;
        applyRecord(rec, {
          handle: prep.handle,
          assetBytes: prep.assetBytes,
          restoreAssets: prep.restoreAssets,
          clean: prep.clean,
          savedKind: prep.savedKind,
          savedAt: prep.savedAt
        });
        const name = rec.title || "未命名项目";
        if (prep.mode === "written") {
          merge.afterWriteback(rec, prep.backup);
        } else if (prep.mode === "same") {
          toast.show(`草稿与本地文件一致，已打开「${name}」`);
        } else {
          const missing = assets.missingIds(store.project).length;
          toast.show(
            `已恢复草稿「${name}」${missing > 0 ? `；${missing} 个素材需要重新关联` : ""}`,
            missing > 0 ? { kind: "warn" } : void 0
          );
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? "未知错误");
        console.warn("打开草稿失败：", msg);
        toast.show(`打开草稿失败：${msg}`, { kind: "warn" });
        return false;
      }
    }
    async function saveCurrentForSwitch() {
      cancelPending();
      const { record, snapRev } = await writeInternal({ manual: true });
      if (record) {
        store.markSaved("draft", record.savedAt, snapRev);
        if (store.rev !== snapRev) {
          schedule();
        }
      }
      return record;
    }
    async function restore(record) {
      if (!record) return false;
      if (record.key === currentKey) return false;
      if (!store.isDirty()) {
        return await applyWithFeedback(record);
      }
      const choice = await dialog.open({
        title: "恢复草稿前，先处理当前的改动",
        content: [
          h(
            "p",
            { class: "dialog-text" },
            `当前项目有尚未保存的修改，恢复「${record.title || "未命名项目"}」会替换编辑区里的内容。`
          ),
          h(
            "p",
            { class: "dialog-hint" },
            "可以先把当前内容存为草稿，之后再从草稿列表恢复它。"
          )
        ],
        actions: [
          { label: "取消", value: "cancel" },
          { label: "直接恢复", value: "discard" },
          { label: "先存为草稿再恢复", value: "save", primary: true }
        ],
        dismissValue: "cancel"
      });
      if (choice === "save") {
        const saved = await saveCurrentForSwitch();
        if (!saved) {
          toast.show("当前改动保存失败，已取消恢复", { kind: "warn" });
          return false;
        }
        return await applyWithFeedback(record);
      }
      if (choice === "discard") {
        await dropTemp();
        return await applyWithFeedback(record);
      }
      return false;
    }
    async function remove(record) {
      if (!record) return false;
      const isCurrent = record.key === currentKey;
      if (isCurrent) {
        cancelPending();
        currentKey = null;
        suppressAuto = true;
        hasUnboundAutoDraft = false;
        autoDraftNotifiedInSession = false;
      }
      deletedKeys.add(record.key);
      const ok = await enqueue(async () => {
        try {
          await db.remove(record.key);
          const left = await db.get(record.key);
          if (left) {
            await db.remove(record.key);
          }
          return true;
        } catch {
          return false;
        }
      });
      if (isCurrent) {
        store.markUnsaved();
      }
      toast.show(
        `已删除草稿「${record.title || "未命名项目"}」${isCurrent ? "；编辑区内容还在，尚未保存" : ""}`
      );
      return ok;
    }
    async function checkStartupRecovery() {
      try {
        const records = await db.list();
        const temps = records.filter((r) => !r.manual);
        if (temps.length === 0) return null;
        const record = temps[0];
        if (db.muted) {
          return await applyWithFeedback(record);
        }
        const when = formatTime(record.updatedAt, true);
        const name = record.title || "未命名项目";
        const others = temps.length - 1;
        const muteBox = h("input", { type: "checkbox" });
        const choice = await dialog.open({
          title: "恢复上次的草稿？",
          content: [
            h(
              "p",
              { class: "dialog-text" },
              `发现「${name}」有一份没保存的改动，最后修改于 ${when}。`
            ),
            h(
              "p",
              { class: "dialog-hint" },
              "草稿只存了文字和结构，图片 / 视频需要重新关联。"
            ),
            others > 0 ? h(
              "p",
              { class: "dialog-hint" },
              `另外还有 ${others} 份草稿，可以点顶栏的「草稿」查看。`
            ) : null,
            h("label", { class: "check" }, [muteBox, h("span", null, "本次会话不再提示")])
          ],
          actions: [
            { label: "丢弃草稿", value: "discard" },
            { label: "恢复", value: "restore", primary: true }
          ],
          dismissValue: "discard"
        });
        if (muteBox.checked) {
          db.setMuted(true);
        }
        if (choice === "restore") {
          return await applyWithFeedback(record);
        }
        await db.remove(record.key);
        toast.show("已丢弃那份草稿");
        return null;
      } catch (err) {
        console.warn("读取草稿失败：", err instanceof Error ? err.message : String(err));
        return null;
      }
    }
    const unsubscribeStore = store.subscribe((info) => {
      if (info.transient || info.origin === "io" || info.origin === "select") {
        return;
      }
      if (!store.isDirty()) {
        void settled();
        return;
      }
      if (!isAutoSaveEnabled()) {
        return;
      }
      schedule();
    });
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flush();
      }
    };
    const onPageHide = () => {
      void flush();
    };
    const onBeforeUnload = () => {
      void flush();
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", onPageHide);
      window.addEventListener("beforeunload", onBeforeUnload);
    }
    function onManualSaved(listener) {
      savedListeners.add(listener);
      return () => {
        savedListeners.delete(listener);
      };
    }
    function dispose() {
      cancelPending();
      unsubscribeStore();
      savedListeners.clear();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("pagehide", onPageHide);
        window.removeEventListener("beforeunload", onBeforeUnload);
      }
    }
    return {
      get currentKey() {
        return currentKey;
      },
      get suppressAuto() {
        return suppressAuto;
      },
      get hasAutoDraft() {
        return hasUnboundAutoDraft;
      },
      merge,
      db,
      store,
      dialog,
      write,
      schedule,
      flush,
      cancelPending,
      saveManual,
      currentIsTemp,
      dropTemp,
      afterFileSave,
      abandonCurrent,
      resetSession,
      settled,
      applyRecord,
      restore,
      remove,
      checkStartupRecovery,
      onManualSaved,
      dispose
    };
  }

  // src/ui/features/markdown/markdown-ui.ts
  var IMPORT_ACCEPT = ".md,.markdown,text/markdown";
  var MAX_PRECHECK_ROUNDS = 300;
  function errorMessage2(err) {
    return err instanceof Error ? err.message : String(err ?? "未知错误");
  }
  function toBlobPart3(bytes) {
    if (bytes.buffer instanceof ArrayBuffer) {
      return bytes;
    }
    return bytes.slice();
  }
  function downloadBytes(bytes, name, mime) {
    const blob = new Blob([toBlobPart3(bytes)], { type: mime });
    const url = URL.createObjectURL(blob);
    const link2 = document.createElement("a");
    link2.href = url;
    link2.download = name;
    document.body.appendChild(link2);
    link2.click();
    document.body.removeChild(link2);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 2e3);
  }
  function readTextFile(file) {
    if (typeof file.text === "function") {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`读取文件「${file.name}」失败`));
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsText(file);
    });
  }
  function readBytesFile(file) {
    if (typeof file.arrayBuffer === "function") {
      return file.arrayBuffer().then((buf) => new Uint8Array(buf));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`读取文件「${file.name}」失败`));
      reader.onload = () => {
        const res = reader.result;
        if (res instanceof ArrayBuffer) {
          resolve(new Uint8Array(res));
        } else {
          reject(new Error(`读取文件「${file.name}」失败`));
        }
      };
      reader.readAsArrayBuffer(file);
    });
  }
  function pickFilesWithInput(opts) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = Boolean(opts.multiple);
      if (opts.accept) {
        input.accept = opts.accept;
      }
      input.style.display = "none";
      document.body.appendChild(input);
      let finished = false;
      const finish = (files) => {
        if (finished) return;
        finished = true;
        window.removeEventListener("focus", onFocus);
        if (input.parentNode) {
          input.parentNode.removeChild(input);
        }
        resolve(files);
      };
      const onFocus = () => {
        window.setTimeout(() => finish([]), 300);
      };
      input.addEventListener("change", () => {
        finish(Array.from(input.files ?? []));
      });
      input.addEventListener("cancel", () => {
        finish([]);
      });
      window.addEventListener("focus", onFocus);
      input.click();
    });
  }
  function joinLines(lines) {
    const out = [];
    lines.forEach((line, idx) => {
      if (idx > 0) out.push(h("br"));
      out.push(line);
    });
    return out;
  }
  function formatWarningLine(w) {
    const link2 = w.link;
    const label = link2.label || (link2.type === "node" ? `→ ${w.targetTitle}` : link2.target || "");
    let locationText;
    if (w.kind === "broken-node") {
      locationText = "不存在的节点";
    } else if (link2.type === "axis") {
      locationText = formatTargetLocation({
        kind: "axis",
        title: w.targetAxisTitle || w.targetTitle,
        axisTitle: w.targetAxisTitle,
        pageTitle: w.targetPageTitle
      });
    } else {
      locationText = formatTargetLocation({
        kind: "node",
        title: w.targetTitle,
        axisTitle: w.targetAxisTitle,
        pageTitle: w.targetPageTitle,
        unfiled: w.targetUnfiled
      });
    }
    const reason = w.kind === "deep-target" ? "目标已降级为正文，无法生成链接" : w.kind === "broken-node" ? "目标节点不存在" : "目标不在本次导出范围内";
    return `《${w.sourceAxisTitle}》的节点「${w.sourceTitle}」：链接「${label}」→ ${locationText}（${reason}）`;
  }
  var MEDIA_KIND_LABEL = {
    image: "图片",
    video: "视频",
    audio: "音频",
    file: "文件"
  };
  function createMarkdownUi(opts) {
    const { store, assets, dialog, toast, confirmDiscard, onProjectReplaced } = opts;
    const chooseImportFiles = opts.pickImportFiles ?? (() => pickFilesWithInput({ accept: IMPORT_ACCEPT, multiple: true }));
    const chooseMediaFiles = opts.pickMediaFiles ?? (() => pickFilesWithInput({ multiple: true }));
    function adoptEmbeddedAssets(embeddedAssets) {
      for (const [assetId, payload] of embeddedAssets.entries()) {
        assets.adopt(assetId, payload.bytes, payload.mime);
      }
    }
    function selectFirstImported(imported) {
      const firstPage = imported.pages[0];
      if (!firstPage) return;
      let firstAxisId = null;
      let firstNodeId = null;
      for (const axis of firstPage.axes) {
        firstAxisId = axis.id;
        if (axis.nodes.length > 0 && axis.nodes[0]) {
          firstNodeId = axis.nodes[0];
        }
        break;
      }
      if (firstNodeId) {
        store.select(firstNodeId);
      } else if (firstAxisId) {
        store.select(null, firstAxisId);
      }
    }
    function reportImport(imported, title, extraWarnings) {
      const stats = imported.stats;
      const summary = `导入 ${stats.pages} 个页面 / ${stats.axes} 条时间轴 / ${stats.nodes} 个节点` + (stats.media > 0 ? ` / ${stats.media} 个媒体` : "");
      const warnings = [...imported.warnings, ...extraWarnings ?? []];
      if (warnings.length > 0) {
        return dialog.alert({
          title: "Markdown 已导入",
          message: joinLines([title, summary, "", ...warnings])
        }).then(() => ({ imported, warnings }));
      }
      toast.show(`${title}：${summary}`);
      return Promise.resolve({ imported, warnings: [] });
    }
    async function openEntryModal() {
      const choice = await dialog.open({
        title: "Markdown",
        content: [
          h(
            "p",
            { class: "dialog-text" },
            "Markdown 可以在时间轴和 Markdown 文档之间互相转换。请选择要进行的操作："
          ),
          h(
            "p",
            { class: "dialog-hint" },
            joinLines([
              "导出：单条时间轴导出为一个 md（有媒体时打包成 zip）；整页或多条时间轴导出为文件夹结构的 zip。",
              "导入：支持 .md 文件和本工具导出的 .zip。"
            ])
          )
        ],
        actions: [
          { label: "取消", value: null },
          { label: "导入 Markdown", value: "import" },
          { label: "导出 Markdown", value: "export", primary: true }
        ],
        dismissValue: null
      });
      if (choice === "import") {
        try {
          await openImportFlow();
        } catch (err) {
          await dialog.alert({ title: "导入 Markdown 失败", message: errorMessage2(err) });
        }
      } else if (choice === "export") {
        try {
          await openExportModal();
        } catch (err) {
          await dialog.alert({ title: "导出 Markdown 失败", message: errorMessage2(err) });
        }
      }
    }
    function defaultExportState() {
      const page = store.activePage();
      return {
        axisIds: page.axes.map((axis) => axis.id),
        explicitPageIds: [page.id]
      };
    }
    function showExportSelectionDialog(state) {
      const project = store.project;
      const axisSet = new Set(state.axisIds);
      const explicitSet = new Set(state.explicitPageIds);
      const tree = h("div", { class: "md-tree" });
      const countText = h("p", { class: "dialog-hint" });
      let nextBtn = null;
      const commitState = () => {
        state.axisIds = Array.from(axisSet);
        state.explicitPageIds = Array.from(explicitSet);
        const count = axisSet.size;
        countText.textContent = count > 0 ? `已选 ${count} 条时间轴` : "请至少选择一条时间轴";
        if (nextBtn) {
          nextBtn.disabled = count === 0;
        }
      };
      let totalUnfiled = 0;
      for (const page of project.pages) {
        totalUnfiled += page.unfiled.length;
        const axisBoxes = [];
        const pageBox = h("input", {
          type: "checkbox",
          "data-page-id": page.id,
          disabled: page.axes.length === 0
        });
        const syncPage = () => {
          if (page.axes.length === 0) {
            pageBox.checked = false;
            pageBox.indeterminate = false;
            return;
          }
          const selectedCount = page.axes.filter((axis) => axisSet.has(axis.id)).length;
          const all = selectedCount === page.axes.length;
          pageBox.checked = all;
          pageBox.indeterminate = selectedCount > 0 && !all;
          for (const box of axisBoxes) {
            const aid = box.getAttribute("data-axis-id") ?? "";
            box.checked = axisSet.has(aid);
          }
        };
        pageBox.addEventListener("change", () => {
          if (pageBox.checked) {
            for (const axis of page.axes) {
              axisSet.add(axis.id);
            }
            if (page.axes.length > 0) {
              explicitSet.add(page.id);
            }
          } else {
            for (const axis of page.axes) {
              axisSet.delete(axis.id);
            }
            explicitSet.delete(page.id);
          }
          syncPage();
          commitState();
        });
        const axisList = h(
          "div",
          { class: "md-axes" },
          page.axes.map((axis) => {
            const box = h("input", {
              type: "checkbox",
              "data-axis-id": axis.id
            });
            axisBoxes.push(box);
            box.addEventListener("change", () => {
              if (box.checked) {
                axisSet.add(axis.id);
              } else {
                axisSet.delete(axis.id);
                explicitSet.delete(page.id);
              }
              const allSelected = page.axes.length > 0 && page.axes.every((a) => axisSet.has(a.id));
              if (!allSelected) {
                explicitSet.delete(page.id);
              }
              syncPage();
              commitState();
            });
            return h("label", { class: "check md-axis" }, [
              box,
              h("span", null, `${axis.title}（${axis.nodes.length} 个顶层节点）`)
            ]);
          })
        );
        tree.appendChild(
          h("div", { class: "md-page" }, [
            h("label", { class: "check md-page-title" }, [
              pageBox,
              h("span", null, `页面：${page.title}`)
            ]),
            axisList
          ])
        );
        syncPage();
      }
      const content = [
        h("p", { class: "dialog-text" }, "勾选要导出的页面或时间轴（可以跨页面多选）："),
        tree,
        countText
      ];
      if (totalUnfiled > 0) {
        content.push(
          h(
            "p",
            { class: "dialog-hint" },
            `提示：当前项目有 ${totalUnfiled} 个未归类节点，不属于任何时间轴，不参与导出。`
          )
        );
      }
      content.push(
        h(
          "p",
          { class: "dialog-hint" },
          joinLines([
            "只勾一条时间轴：导出单个 md；这条时间轴有媒体时改为下载 zip（根目录是 md 和 assets/）。",
            "勾选整页或同页多条时间轴：下载页面文件夹结构的 zip；勾选多个页面：最外层再加一个项目文件夹。"
          ])
        )
      );
      return dialog.open({
        title: "导出 Markdown",
        wide: true,
        content,
        actions: [
          { label: "取消", value: null },
          { label: "下一步", value: "go", primary: true, disabled: axisSet.size === 0 }
        ],
        dismissValue: null,
        onOpen: (box) => {
          nextBtn = box.querySelector(".dialog-actions .btn-primary");
          commitState();
        },
        onAction: (val) => {
          if (val === "go" && axisSet.size === 0) {
            toast.show("至少要勾选一条时间轴", { kind: "warn" });
            return false;
          }
          return void 0;
        }
      });
    }
    function showPreflightDialog(warnings, expandableIds) {
      const list2 = h(
        "ul",
        { class: "md-warning-list" },
        warnings.map((w) => h("li", null, formatWarningLine(w)))
      );
      const actions = [
        { label: "取消，返回选择", value: "cancel" },
        { label: "仍然导出", value: "downgrade", primary: expandableIds.length === 0 }
      ];
      if (expandableIds.length > 0) {
        actions.push({
          label: "一并导出目标所在的时间轴",
          value: "expand",
          primary: true
        });
      }
      return dialog.open({
        title: "有链接指向导出范围之外",
        wide: true,
        content: [
          h(
            "p",
            { class: "dialog-text" },
            "下面这些链接的目标不在本次导出范围内（或被降级为正文）。请选择处理方式："
          ),
          list2,
          h(
            "p",
            { class: "dialog-hint" },
            joinLines([
              "仍然导出：这些链接会变成「〔失效链接：…〕」文本，不会留下死链。",
              "一并导出：自动把目标所在的时间轴（以及它所在的页面）加入本次导出，然后重新检查。"
            ])
          )
        ],
        actions,
        dismissValue: "cancel"
      });
    }
    async function runExportFlow(initial) {
      const project = store.project;
      let selectedAxisIds = [...initial.axisIds];
      const explicitPageIds = [...initial.explicitPageIds];
      let rounds = 0;
      while (rounds++ <= MAX_PRECHECK_ROUNDS) {
        let precheck;
        try {
          precheck = precheckMarkdownExport(project, selectedAxisIds, { explicitPageIds });
        } catch (err) {
          await dialog.alert({ title: "导出失败", message: errorMessage2(err) });
          return null;
        }
        if (precheck.warnings.length === 0) {
          break;
        }
        const currentSet = new Set(selectedAxisIds);
        const expandable = precheck.addAxisIds.filter((id) => !currentSet.has(id));
        const choice = await showPreflightDialog(precheck.warnings, expandable);
        if (choice === "cancel") {
          return "back";
        }
        if (choice === "expand" && expandable.length > 0) {
          selectedAxisIds = [...selectedAxisIds, ...expandable];
          continue;
        }
        break;
      }
      if (rounds > MAX_PRECHECK_ROUNDS) {
        await dialog.alert({ title: "导出失败", message: "链接关系过于复杂，无法完成预检" });
        return null;
      }
      let result;
      try {
        result = await exportMarkdown(
          project,
          selectedAxisIds,
          (assetId) => assets.bytesOf(assetId),
          { explicitPageIds }
        );
      } catch (err) {
        await dialog.alert({ title: "导出失败", message: errorMessage2(err) });
        return null;
      }
      let outputLabel = "";
      try {
        if (result.kind === "folder") {
          const win = globalThis;
          if (typeof win.showDirectoryPicker === "function") {
            const pickedDir = await win.showDirectoryPicker({ mode: "readwrite" });
            for (const entry of result.entries) {
              await writeFileAtRelPath(pickedDir, entry.name, entry.bytes);
            }
            outputLabel = `已导出到文件夹 ${pickedDir.name}/${result.folderName}`;
          } else {
            const mdEntries = result.entries.filter((e) => /\.md$/i.test(e.name));
            for (const entry of mdEntries) {
              const base = entry.name.split("/").pop() || entry.name;
              downloadBytes(entry.bytes, base, "text/markdown;charset=utf-8");
            }
            outputLabel = `当前浏览器不支持文件夹导出，已逐个下载 ${mdEntries.length} 个 .md 文件`;
          }
        } else {
          const mdBytes = new TextEncoder().encode(result.text);
          downloadBytes(mdBytes, result.fileName, "text/markdown;charset=utf-8");
          outputLabel = `已导出 ${result.fileName}`;
        }
      } catch (err) {
        if (err && typeof err === "object" && "name" in err && err.name === "AbortError") {
          return null;
        }
        await dialog.alert({ title: "导出失败", message: errorMessage2(err) });
        return null;
      }
      const lines = [
        `${outputLabel}（${result.stats.pages} 个页面 / ${result.stats.axes} 条时间轴 / ${result.stats.nodes} 个节点）`,
        ...result.notes,
        ...result.warnings.filter((w) => typeof w === "string")
      ];
      if (lines.length > 1) {
        await dialog.alert({
          title: "Markdown 已导出",
          message: joinLines(lines)
        });
      } else {
        toast.show(
          `${outputLabel}（${result.stats.axes} 条时间轴，${result.stats.nodes} 个节点）`
        );
      }
      const resultName = result.kind === "folder" ? result.folderName : result.fileName;
      return { result, fileName: resultName };
    }
    async function openExportModal(initial) {
      const state = initial ? {
        axisIds: [...initial.axisIds],
        explicitPageIds: [...initial.explicitPageIds]
      } : defaultExportState();
      for (; ; ) {
        const action = await showExportSelectionDialog(state);
        if (action !== "go") return null;
        if (state.axisIds.length === 0) {
          toast.show("至少要勾选一条时间轴", { kind: "warn" });
          continue;
        }
        const outcome = await runExportFlow(state);
        if (outcome === "back") continue;
        return outcome;
      }
    }
    function askMediaChoice(refs) {
      const list2 = h(
        "ul",
        { class: "md-warning-list" },
        refs.map(
          (ref) => h(
            "li",
            null,
            `${MEDIA_KIND_LABEL[ref.kind]}：${ref.caption || "（无图注）"} → ${ref.dest}（节点「${ref.nodeTitle}」）`
          )
        )
      );
      return dialog.open({
        title: "导入 Markdown · 发现媒体",
        wide: true,
        content: [
          h(
            "p",
            { class: "dialog-text" },
            `这段 Markdown 里有 ${refs.length} 个媒体引用。要把目标文件一并导入，还是把它们保留为普通正文？`
          ),
          list2,
          h(
            "p",
            { class: "dialog-hint" },
            joinLines([
              "一并导入：需要选择对应的本地目标文件（按文件名匹配）；远程地址离线无法获取，会保留为正文。",
              "降级为普通正文：原始 Markdown 文本原样留在节点正文里，不创建媒体。"
            ])
          )
        ],
        actions: [
          { label: "取消", value: null },
          { label: "降级为普通正文", value: "downgrade" },
          { label: "选择目标文件并导入", value: "import", primary: true }
        ],
        dismissValue: null
      });
    }
    async function readPickedMediaMap() {
      const picked = await chooseMediaFiles();
      if (picked.length === 0) return null;
      const map = /* @__PURE__ */ new Map();
      const failedFiles = [];
      for (const file of picked) {
        try {
          const bytes = await readBytesFile(file);
          const entry = {
            name: file.name,
            bytes,
            mime: file.type || guessMime(file.name)
          };
          map.set(file.name.toLowerCase(), entry);
        } catch {
          failedFiles.push(file.name || "未知文件");
        }
      }
      return { map, failedFiles };
    }
    async function askTimelineTarget(titles) {
      const pages = store.project.pages;
      const activeId = store.activePage().id;
      const defaultNewTitle = titles.length === 1 && titles[0] ? titles[0] : store.nextPageTitle();
      const targetState = {
        mode: "existing",
        selectedPageId: activeId,
        newTitle: defaultNewTitle
      };
      const existingRadio = h("input", {
        type: "radio",
        name: "md-target",
        value: "existing",
        checked: true
      });
      const newRadio = h("input", {
        type: "radio",
        name: "md-target",
        value: "new"
      });
      const select = h(
        "select",
        { class: "select", id: "md-target-page" },
        pages.map((page) => h("option", { value: page.id }, page.title))
      );
      select.value = activeId;
      const input = h("input", {
        class: "input",
        type: "text",
        id: "md-new-page-title",
        value: defaultNewTitle,
        placeholder: "新页面名称"
      });
      existingRadio.addEventListener("change", () => {
        if (existingRadio.checked) targetState.mode = "existing";
      });
      newRadio.addEventListener("change", () => {
        if (newRadio.checked) targetState.mode = "new";
      });
      select.addEventListener("change", () => {
        targetState.selectedPageId = select.value;
      });
      select.addEventListener("focus", () => {
        existingRadio.checked = true;
        targetState.mode = "existing";
      });
      input.addEventListener("input", () => {
        targetState.newTitle = input.value;
      });
      input.addEventListener("focus", () => {
        newRadio.checked = true;
        targetState.mode = "new";
      });
      const titleText = titles.map((t) => `《${t}》`).join("、");
      const action = await dialog.open({
        title: "导入 Markdown · 时间轴",
        wide: true,
        content: [
          h(
            "p",
            { class: "dialog-text" },
            `检测到时间轴级 Markdown：${titleText}。请选择放置位置：`
          ),
          h("div", { class: "choice-list md-target-options" }, [
            h("div", { class: "md-target-row" }, [
              h("label", { class: "check" }, [existingRadio, h("span", null, "添加到已有页面")]),
              select
            ]),
            h("div", { class: "md-target-row" }, [
              h("label", { class: "check" }, [newRadio, h("span", null, "新建页面并建立时间轴")]),
              input
            ])
          ]),
          h("p", { class: "dialog-hint" }, "导入内容会追加到当前项目，可以按 Ctrl+Z 一步撤销。")
        ],
        actions: [
          { label: "取消", value: null },
          { label: "导入", value: "go", primary: true }
        ],
        dismissValue: null
      });
      if (action !== "go") return null;
      if (targetState.mode === "new") {
        return {
          createNewPage: true,
          newPageTitle: targetState.newTitle.trim() || defaultNewTitle
        };
      }
      const targetPage = store.findPage(targetState.selectedPageId) ?? store.activePage();
      return {
        createNewPage: false,
        targetPageId: targetPage.id
      };
    }
    async function handleArchive(source) {
      const axisCount = source.pages.reduce((sum, p) => sum + p.axes.length, 0);
      if (source.level === "project") {
        const choice = await dialog.open({
          title: "导入 Markdown · 项目",
          wide: true,
          content: [
            h(
              "p",
              { class: "dialog-text" },
              `检测到项目级 Markdown《${source.title}》，包含 ${source.pages.length} 个页面、${axisCount} 条时间轴。`
            ),
            h(
              "p",
              { class: "dialog-text" },
              "可以打开此项目（替换当前项目），也可以把这个项目中的页面追加到当前项目。"
            )
          ],
          actions: [
            { label: "取消", value: null },
            { label: "追加页面到当前项目", value: "append" },
            { label: "打开此项目", value: "open", primary: true }
          ],
          dismissValue: null
        });
        if (!choice) return null;
        if (choice === "open") {
          if (store.isDirty()) {
            const ok = await confirmDiscard("打开导入的项目");
            if (!ok) return null;
          }
          const prepared3 = prepareMarkdownImport(source, {});
          assets.clear();
          adoptEmbeddedAssets(prepared3.embeddedAssets);
          const applied = applyMarkdownImportToStore(store, prepared3, {
            mode: "replace",
            projectTitle: source.title
          });
          onProjectReplaced?.();
          return reportImport(prepared3, `已打开项目《${source.title}》`, applied.warnings.slice(prepared3.warnings.length));
        }
        const prepared2 = prepareMarkdownImport(source, {});
        adoptEmbeddedAssets(prepared2.embeddedAssets);
        applyMarkdownImportToStore(store, prepared2, {
          mode: "append",
          createNewPage: true,
          undoLabel: "导入 Markdown 项目"
        });
        selectFirstImported(prepared2);
        return reportImport(prepared2, `已把项目《${source.title}》的页面追加到当前项目`);
      }
      if (source.level === "page") {
        const choice = await dialog.open({
          title: "导入 Markdown · 页面",
          wide: true,
          content: [
            h(
              "p",
              { class: "dialog-text" },
              `检测到页面级 Markdown《${source.title}》，包含 ${axisCount} 条时间轴。`
            ),
            h("p", { class: "dialog-text" }, "是否将此页面追加到当前项目？")
          ],
          actions: [
            { label: "取消", value: null },
            { label: "追加页面", value: "append", primary: true }
          ],
          dismissValue: null
        });
        if (choice !== "append") return null;
        const prepared2 = prepareMarkdownImport(source, {});
        adoptEmbeddedAssets(prepared2.embeddedAssets);
        applyMarkdownImportToStore(store, prepared2, {
          mode: "append",
          createNewPage: true,
          undoLabel: "导入 Markdown 页面"
        });
        selectFirstImported(prepared2);
        return reportImport(prepared2, `已把页面《${source.title}》追加到当前项目`);
      }
      const firstAxes = source.pages[0]?.axes ?? [];
      const axisTitles = firstAxes.map((axis) => axis.title);
      const target = await askTimelineTarget(axisTitles);
      if (!target) return null;
      const prepared = prepareMarkdownImport(source, {});
      adoptEmbeddedAssets(prepared.embeddedAssets);
      applyMarkdownImportToStore(store, prepared, {
        mode: "append",
        createNewPage: target.createNewPage,
        targetPageId: target.targetPageId,
        newPageTitle: target.newPageTitle,
        undoLabel: "导入 Markdown 时间轴"
      });
      selectFirstImported(prepared);
      const labelTitle = axisTitles[0] ?? source.title;
      return reportImport(prepared, `已导入时间轴《${labelTitle}》`);
    }
    async function handleBareMarkdowns(items) {
      const refs = [];
      for (const item of items) {
        refs.push(...collectMediaRefs(item.text));
      }
      let mediaStrategy = "embed";
      let mediaFiles;
      let failedMediaFiles = [];
      if (refs.length > 0) {
        const mediaChoice = await askMediaChoice(refs);
        if (!mediaChoice) return null;
        if (mediaChoice === "downgrade") {
          mediaStrategy = "downgrade";
        } else {
          const picked = await readPickedMediaMap();
          if (!picked) return null;
          mediaStrategy = "embed";
          mediaFiles = picked.map;
          failedMediaFiles = picked.failedFiles;
        }
      }
      const target = await askTimelineTarget(items.map((item) => item.title));
      if (!target) return null;
      const source = {
        level: "axis",
        title: items.length === 1 && items[0] ? items[0].title : "导入的时间轴",
        pages: [
          {
            title: "",
            axes: items.map((item) => ({
              title: item.title,
              path: `${item.title}.md`,
              text: item.text,
              assets: {}
            }))
          }
        ],
        warnings: []
      };
      const prepared = prepareMarkdownImport(source, {
        bodyMedia: true,
        mediaStrategy,
        mediaFiles
      });
      adoptEmbeddedAssets(prepared.embeddedAssets);
      applyMarkdownImportToStore(store, prepared, {
        mode: "append",
        createNewPage: target.createNewPage,
        targetPageId: target.targetPageId,
        newPageTitle: target.newPageTitle,
        undoLabel: "导入 Markdown 时间轴"
      });
      selectFirstImported(prepared);
      const summaryTitle = items.length === 1 && items[0] ? `已导入时间轴《${items[0].title}》` : `已导入 ${items.length} 条时间轴`;
      const extraWarnings = failedMediaFiles.length > 0 ? [`以下媒体文件读取失败，已跳过：${failedMediaFiles.join("、")}`] : void 0;
      const outcome = await reportImport(prepared, summaryTitle, extraWarnings);
      if (failedMediaFiles.length > 0) {
        toast.show(`以下媒体文件读取失败，已跳过：${failedMediaFiles.join("、")}`, {
          kind: "warn",
          duration: 6e3
        });
      }
      return outcome;
    }
    async function importFiles(files) {
      if (files.length === 0) return null;
      const mdFiles = [];
      const relEntries = [];
      for (const file of files) {
        const rel = file.webkitRelativePath || "";
        if (rel && rel.includes("/")) {
          try {
            relEntries.push({ name: rel, bytes: await readBytesFile(file) });
          } catch {
          }
          continue;
        }
        const lower = file.name.toLowerCase();
        if (/\.(md|markdown)$/.test(lower)) {
          mdFiles.push(file);
        }
      }
      if (mdFiles.length === 0 && relEntries.length === 0) {
        await dialog.alert({
          title: "导入 Markdown",
          message: "请选择 .md / .markdown 文件，或包含 Markdown 的文件夹"
        });
        return null;
      }
      const results = [];
      if (relEntries.length > 0) {
        try {
          const source = inspectMarkdownFolderEntries(relEntries);
          results.push(await handleArchive(source));
        } catch (err) {
          await dialog.alert({
            title: "导入 Markdown 失败",
            message: errorMessage2(err)
          });
        }
      }
      if (mdFiles.length > 0) {
        const items = [];
        for (const mdFile of mdFiles) {
          try {
            const text = await readTextFile(mdFile);
            const title = (mdFile.name || "未命名时间轴").replace(/\.(md|markdown)$/i, "");
            items.push({ name: mdFile.name, title, text });
          } catch (err) {
            await dialog.alert({
              title: "导入 Markdown 失败",
              message: `「${mdFile.name}」：${errorMessage2(err)}`
            });
          }
        }
        if (items.length > 0) {
          try {
            results.push(await handleBareMarkdowns(items));
          } catch (err) {
            await dialog.alert({
              title: "导入 Markdown 失败",
              message: errorMessage2(err)
            });
            return results;
          }
        }
      }
      return results;
    }
    async function collectDirectoryEntries(dir, prefix = "") {
      const out = [];
      if (typeof dir.entries !== "function") return out;
      for await (const [name, entry] of dir.entries()) {
        const rel = prefix ? `${prefix}/${name}` : name;
        const asDir = entry;
        const asFile = entry;
        if (typeof asFile.getFile === "function") {
          const file = await asFile.getFile();
          out.push({ name: rel, bytes: new Uint8Array(await file.arrayBuffer()) });
        } else if (typeof asDir.entries === "function") {
          out.push(...await collectDirectoryEntries(asDir, rel));
        }
      }
      return out;
    }
    async function importDirectory(dirHandle) {
      const ok = await ensureDirPermission(dirHandle, "read");
      if (!ok) {
        await dialog.alert({ title: "导入 Markdown 失败", message: "未获得文件夹读取权限" });
        return null;
      }
      const entries = await collectDirectoryEntries(dirHandle, dirHandle.name || "");
      const source = inspectMarkdownFolderEntries(entries);
      return await handleArchive(source);
    }
    async function openImportDirectoryFlow() {
      const win = globalThis;
      if (typeof win.showDirectoryPicker !== "function") {
        await dialog.alert({
          title: "导入 Markdown 文件夹",
          message: "当前浏览器不支持选择文件夹，请使用 Chrome 或 Edge 打开。"
        });
        return null;
      }
      try {
        const dir = await win.showDirectoryPicker({ mode: "read" });
        return await importDirectory(dir);
      } catch (err) {
        if (err && typeof err === "object" && "name" in err && err.name === "AbortError") {
          return null;
        }
        await dialog.alert({ title: "导入 Markdown 失败", message: errorMessage2(err) });
        return null;
      }
    }
    async function openImportFlow() {
      const files = await chooseImportFiles();
      if (files.length === 0) return null;
      return await importFiles(files);
    }
    return {
      openEntryModal,
      openExportModal,
      openImportFlow,
      openImportDirectoryFlow,
      importDirectory,
      importFiles
    };
  }

  // src/ui/features/media/importer.ts
  function isMediaFile(file) {
    return mediaKindOfFile(file) !== "other";
  }
  function resolveAcceptString(acceptKind) {
    if (acceptKind === "image") return "image/*";
    if (acceptKind === "av") return "video/*,audio/*";
    return "image/*,video/*,audio/*";
  }
  function resolvePickerAccept(acceptKind) {
    if (acceptKind === "image") {
      return {
        "image/*": [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".avif"]
      };
    }
    if (acceptKind === "av") {
      return {
        "video/*": [".mp4", ".webm", ".mov", ".mkv", ".ogv"],
        "audio/*": [".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac"]
      };
    }
    return {
      "image/*": [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".avif"],
      "video/*": [".mp4", ".webm", ".mov", ".mkv", ".ogv"],
      "audio/*": [".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac"]
    };
  }
  function isExternalFileDrag(ev) {
    const dt = ev.dataTransfer;
    if (!dt) return false;
    return Array.from(dt.types || []).includes("Files");
  }
  async function pickLocalFilesWithHandles(opts) {
    const win = globalThis;
    if (typeof win.showOpenFilePicker === "function") {
      try {
        const pickerOpts = opts.anyType ? { multiple: true } : {
          multiple: true,
          types: [
            {
              description: "媒体文件",
              accept: resolvePickerAccept(opts.acceptKind)
            }
          ]
        };
        const handles = await win.showOpenFilePicker(pickerOpts);
        const out = [];
        for (const fh of handles) {
          const file = await fh.getFile();
          out.push({ file, handle: fh });
        }
        return out;
      } catch (err) {
        if (err && typeof err === "object" && "name" in err && err.name === "AbortError") {
          return [];
        }
      }
    }
    return await new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.accept = opts.anyType ? "" : opts.accept || "image/*,video/*,audio/*";
      input.style.display = "none";
      document.body.appendChild(input);
      let finished = false;
      const finish = (files) => {
        if (finished) return;
        finished = true;
        window.removeEventListener("focus", onFocus);
        if (input.parentNode) input.parentNode.removeChild(input);
        resolve(files.map((file) => ({ file, handle: null })));
      };
      const onFocus = () => {
        setTimeout(() => {
          finish([]);
        }, 300);
      };
      input.addEventListener("cancel", () => finish([]));
      input.addEventListener("change", () => finish(Array.from(input.files || [])));
      window.addEventListener("focus", onFocus);
      input.click();
    });
  }
  function formatImportMessage(result) {
    if (!result.added) return "";
    let message;
    if (result.copied > 0 && result.linked > 0) {
      message = `已导入 ${result.added} 个媒体文件（${result.copied} 个已复制到项目 assets/，${result.linked} 个仅引用原文件）`;
    } else if (result.linked > 0) {
      message = `已引用 ${result.linked} 个外部媒体文件`;
    } else {
      message = `已复制 ${result.added} 个媒体文件到项目 assets/`;
    }
    if (result.oversized > 0) {
      message += `；其中 ${result.oversized} 个超过 ${formatSize(MAX_EMBED_BYTES)}，建议改为引用模式`;
    }
    return message;
  }
  function createMediaImporter(opts) {
    const {
      store,
      assets,
      fsio,
      dialog,
      toast,
      getStoragePolicy,
      onRememberPolicy,
      onRefresh
    } = opts;
    function askMode(files) {
      if (files.length === 0) return Promise.resolve(null);
      const total = files.reduce((sum, f) => sum + (f.size || 0), 0);
      let picked = null;
      let remember = false;
      let confirmButton = null;
      const choiceButtons = [];
      const makeChoice = (mode) => {
        const btn = h(
          "button",
          {
            class: "choice",
            type: "button",
            role: "radio",
            "aria-checked": "false",
            "data-mode": mode,
            "data-autofocus": mode === "embed" ? "" : void 0,
            onclick: () => {
              picked = mode;
              for (const el of choiceButtons) {
                const active = el === btn;
                el.classList.toggle("is-picked", active);
                el.setAttribute("aria-checked", active ? "true" : "false");
              }
              if (confirmButton) confirmButton.disabled = false;
            }
          },
          [
            h(
              "span",
              { class: "choice-title" },
              mode === "embed" ? "复制到项目 assets/ 文件夹" : "仅引用外部原文件"
            ),
            h(
              "span",
              { class: "choice-desc" },
              mode === "embed" ? "在项目文件夹的 assets/ 内保存一份副本，移动项目或换电脑都不会丢图。" : "不复制大文件，省磁盘空间并保留文件引用；原文件移动或删除后需重新关联。"
            )
          ]
        );
        choiceButtons.push(btn);
        return btn;
      };
      const rememberCheck = h("input", {
        type: "checkbox",
        "data-role": "remember-asset-mode",
        onchange: (ev) => {
          remember = ev.target.checked;
        }
      });
      const title = files.length > 1 ? `导入 ${files.length} 个文件` : `导入「${files[0].name}」`;
      return dialog.open({
        title,
        content: [
          h(
            "p",
            { class: "dialog-text" },
            `${files.length > 1 ? "共 " : "大小 "}${formatSize(total)}。选择这些素材的保存方式：`
          ),
          h(
            "div",
            { class: "choice-list", role: "radiogroup", "aria-label": "保存方式" },
            [makeChoice("embed"), makeChoice("path")]
          ),
          h(
            "label",
            { class: "check dialog-remember-check" },
            [
              rememberCheck,
              h("span", null, "记住我的选择，下次不再询问（可在设置 → 通用中随时修改）")
            ]
          )
        ],
        actions: [
          { label: "取消", value: null },
          { label: "导入", value: "go", primary: true }
        ],
        dismissValue: null,
        onOpen: (box) => {
          confirmButton = box.querySelector(".btn-primary");
          if (confirmButton) confirmButton.disabled = true;
        },
        onAction: (val) => {
          if (val === "go" && !picked) return false;
          return true;
        }
      }).then((res) => res === "go" && picked ? { mode: picked, remember } : null);
    }
    async function resolveModesForFiles(files) {
      const cfg = getStoragePolicy?.() ?? { policy: "threshold", thresholdMb: 50 };
      if (cfg.policy === "copy") {
        return files.map(() => "embed");
      }
      if (cfg.policy === "link") {
        return files.map(() => "path");
      }
      if (cfg.policy === "threshold") {
        const limitBytes = Math.max(1, cfg.thresholdMb) * 1024 * 1024;
        return files.map((file) => (file.size || 0) < limitBytes ? "embed" : "path");
      }
      const answer = await askMode(files);
      if (!answer) return null;
      if (answer.remember) {
        await onRememberPolicy?.(answer.mode === "embed" ? "copy" : "link");
      }
      return files.map(() => answer.mode);
    }
    async function attachLoaded(nodeId, items) {
      if (!store.findNode(nodeId)) {
        return { added: 0, copied: 0, linked: 0, oversized: 0 };
      }
      let added = 0;
      let copied = 0;
      let linked = 0;
      let oversized = 0;
      for (const item of items) {
        const id = uid("as");
        assets.adopt(id, item.data.bytes, item.data.type);
        if (item.mode === "path" && item.handle) {
          await saveAssetHandle(id, item.handle);
        }
        const result = store.addAsset(
          {
            id,
            name: item.data.name,
            mime: item.data.type,
            mode: item.mode,
            path: item.data.path,
            size: item.data.size
          },
          nodeId
        );
        if (item.mode === "embed") {
          copied++;
          if (result.overSize) oversized++;
        } else {
          linked++;
        }
        added++;
      }
      return { added, copied, linked, oversized };
    }
    function reportAttach(result) {
      const message = formatImportMessage(result);
      if (!message) return "";
      toast.show(message, result.oversized > 0 ? { kind: "warn" } : void 0);
      return message;
    }
    async function importWithHandles(nodeId, picked) {
      const media = picked.filter((entry) => isMediaFile(entry.file));
      if (media.length === 0 || !store.findNode(nodeId)) return "";
      const modes = await resolveModesForFiles(media.map((m) => m.file));
      if (!modes) return "";
      const prepared = [];
      for (let i = 0; i < media.length; i++) {
        const entry = media[i];
        const mode = modes[i] ?? "embed";
        try {
          const data = await readLocalFile(entry.file);
          prepared.push({ data, mode, handle: entry.handle });
        } catch {
        }
      }
      if (prepared.length === 0) {
        toast.show("没有文件读取成功", { kind: "error" });
        return "没有文件读取成功";
      }
      return reportAttach(await attachLoaded(nodeId, prepared));
    }
    async function requestImportMedia(nodeId, acceptKind) {
      if (!store.findNode(nodeId)) return;
      const picked = await pickLocalFilesWithHandles({
        accept: resolveAcceptString(acceptKind),
        acceptKind
      });
      if (picked.length === 0) return;
      await importWithHandles(nodeId, picked);
    }
    async function importMediaFiles(nodeId, files, handles) {
      if (!store.findNode(nodeId)) return "";
      const picked = files.map((file, idx) => ({
        file,
        handle: handles?.[idx] ?? null
      }));
      return await importWithHandles(nodeId, picked);
    }
    async function handleDrop(ev, targetNodeId) {
      const files = Array.from(ev.dataTransfer?.files || []);
      if (files.length === 0) return;
      const media = files.filter(isMediaFile);
      if (media.length === 0) {
        toast.show("只支持拖入图片、视频、音频文件；打开项目请使用「文件 → 打开项目」", { kind: "warn" });
        return;
      }
      const nodeId = targetNodeId || store.selection.nodeId;
      if (!nodeId || !store.findNode(nodeId)) {
        toast.show("请先把文件拖到某个节点上，或先选中一个节点", { kind: "warn" });
        return;
      }
      store.select(nodeId);
      await importWithHandles(
        nodeId,
        media.map((file) => ({ file, handle: null }))
      );
    }
    async function relinkFlow(targetAssetId) {
      const pending = assets.missingIds(store.project);
      if (pending.length === 0) {
        toast.show("没有需要关联的素材");
        return;
      }
      if (targetAssetId && assets.has(targetAssetId)) {
        toast.show("该素材已关联");
        return;
      }
      const picked = await pickLocalFilesWithHandles({ anyType: true });
      if (picked.length === 0) return;
      const result = await fsio.relink(picked.map((p) => p.file));
      for (const id of Object.keys(store.project.assets)) {
        if (!hasOwn(store.project.assets, id)) continue;
        const asset = store.project.assets[id];
        if (!asset || asset.mode !== "path" || !assets.has(id)) continue;
        const hit = picked.find(
          (p) => p.handle && p.file.name.toLowerCase() === asset.name.toLowerCase()
        );
        if (hit?.handle) {
          await saveAssetHandle(id, hit.handle);
        }
      }
      if (result.matched > 0) {
        toast.show(
          `已关联 ${result.matched} 个素材${result.stillMissing ? `，还有 ${result.stillMissing} 个没找到` : ""}`
        );
        onRefresh?.();
      } else {
        toast.show("没有匹配上任何缺失的素材（按文件名或原路径匹配）", { kind: "warn" });
      }
    }
    function embedPathAssetsFlow(assetIds) {
      const valid = assetIds.filter((id) => {
        if (!hasOwn(store.project.assets, id)) return false;
        const asset = store.project.assets[id];
        return Boolean(asset && asset.mode === "path" && assets.has(id));
      });
      if (valid.length === 0) {
        toast.show("没有可复制的素材（请先重新关联缺失素材）", { kind: "warn" });
        return;
      }
      const count = store.embedPathAssets(valid);
      if (count > 0) {
        toast.show(`已把 ${count} 个素材改为复制到项目 assets/`);
      }
    }
    async function askEmbedBeforeSaveAs() {
      const linkedPath = Object.keys(store.project.assets).filter((id) => {
        if (!hasOwn(store.project.assets, id)) return false;
        const asset = store.project.assets[id];
        return Boolean(asset && asset.mode === "path" && assets.has(id));
      });
      if (linkedPath.length === 0) return { mode: "keep" };
      const choice = await dialog.open({
        title: "另存为",
        content: h(
          "p",
          { class: "dialog-text" },
          `有 ${linkedPath.length} 个素材当前是外部引用模式。要把它们一并复制到新项目文件夹的 assets/ 里吗？`
        ),
        actions: [
          { label: "取消", value: null },
          { label: "保持外部引用", value: "keep" },
          { label: "复制到 assets/", value: "embed", primary: true }
        ],
        dismissValue: null
      });
      if (choice === "embed") return { mode: "embed", assetIds: linkedPath };
      if (choice === "keep") return { mode: "keep" };
      return null;
    }
    function onWindowDragOver(ev) {
      if (!isExternalFileDrag(ev)) return;
      ev.preventDefault();
      if (ev.dataTransfer) {
        ev.dataTransfer.dropEffect = "copy";
      }
    }
    function onWindowDrop(ev) {
      if (!isExternalFileDrag(ev)) return;
      const files = ev.dataTransfer?.files;
      if (!files || files.length === 0) return;
      ev.preventDefault();
      const targetNodeEl = ev.target instanceof Element ? ev.target.closest(".node[data-node-id]") : null;
      const targetNodeId = targetNodeEl?.dataset.nodeId ?? null;
      void handleDrop(ev, targetNodeId);
    }
    window.addEventListener("dragover", onWindowDragOver);
    window.addEventListener("drop", onWindowDrop);
    function destroy() {
      window.removeEventListener("dragover", onWindowDragOver);
      window.removeEventListener("drop", onWindowDrop);
    }
    return {
      askMode,
      requestImportMedia,
      importMediaFiles,
      handleDrop,
      relinkFlow,
      embedPathAssetsFlow,
      askEmbedBeforeSaveAs,
      destroy
    };
  }

  // src/ui/features/media/player.ts
  var KIND_LABEL3 = {
    image: "图片",
    video: "视频",
    audio: "音频"
  };
  var MIN_SCALE2 = 1;
  var MAX_SCALE2 = 8;
  function clampScale2(value) {
    return Math.max(MIN_SCALE2, Math.min(MAX_SCALE2, Math.round(value * 100) / 100));
  }
  function createMediaPlayer(opts) {
    const { store, assets, toast } = opts;
    let overlay = null;
    let dragCleanup = null;
    let activeNodeId = null;
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let list2 = [];
    let index = 0;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let imgEl = null;
    let labelEl = null;
    function findCaption(nodeId, assetId) {
      if (!nodeId) return "";
      const node = store.findNode(nodeId);
      if (!node) return "";
      const ref = node.media.find((m) => m.asset === assetId);
      return ref?.caption || "";
    }
    function buildImageHint(caption) {
      const extra = list2.length > 1 ? ` · ← → 切换（${index + 1} / ${list2.length}）` : "";
      return `${caption ? `${caption} · ` : ""}滚轮缩放 · 放大后可拖动 · 双击切换 1:1${extra} · 按 Esc 关闭`;
    }
    function applyTransform() {
      if (!imgEl) return;
      imgEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      imgEl.style.cursor = scale > 1 ? dragging ? "grabbing" : "grab" : "zoom-in";
      if (labelEl) {
        labelEl.textContent = `${Math.round(scale * 100)}%`;
      }
    }
    function resetView() {
      scale = 1;
      tx = 0;
      ty = 0;
      applyTransform();
    }
    function zoomBy(delta, origin) {
      if (!imgEl) return;
      const next = clampScale2(scale + delta);
      if (next === scale) return;
      if (origin && scale > 0) {
        const ratio = next / scale;
        tx = origin.x - (origin.x - tx) * ratio;
        ty = origin.y - (origin.y - ty) * ratio;
      }
      scale = next;
      if (scale === 1) {
        tx = 0;
        ty = 0;
      }
      applyTransform();
    }
    function showImage(assetId) {
      const asset = hasOwn(store.project.assets, assetId) ? store.project.assets[assetId] : void 0;
      const url = assets.urlOf(assetId);
      if (!asset || !url) {
        toast.show("这张图片在当前会话里没有内容", { kind: "warn" });
        return;
      }
      const caption = findCaption(activeNodeId, assetId);
      scale = 1;
      tx = 0;
      ty = 0;
      if (imgEl) {
        imgEl.src = url;
        imgEl.alt = caption || asset.name;
        applyTransform();
      }
      const titleEl = overlay?.querySelector(".dialog-player .dialog-title");
      if (titleEl) {
        titleEl.textContent = asset.name;
        titleEl.title = asset.name;
      }
      const openLink = overlay?.querySelector(".player-head-actions a.btn");
      if (openLink) {
        openLink.href = url;
      }
      const hintEl = overlay?.querySelector(".dialog-hint");
      if (hintEl) {
        hintEl.textContent = buildImageHint(caption);
      }
    }
    function step(delta) {
      if (list2.length < 2) {
        toast.show("这个节点只有一张图片");
        return;
      }
      index = (index + delta + list2.length) % list2.length;
      const nextId = list2[index];
      if (nextId) showImage(nextId);
    }
    function close() {
      if (!overlay) return;
      const mediaEls = overlay.querySelectorAll("video, audio");
      for (const el of mediaEls) {
        try {
          el.pause();
        } catch {
        }
        el.removeAttribute("src");
      }
      if (overlay.parentNode) {
        overlay.parentNode.removeChild(overlay);
      }
      overlay = null;
      document.removeEventListener("keydown", onKeyDown, true);
      if (dragCleanup) {
        dragCleanup();
        dragCleanup = null;
      }
      imgEl = null;
      labelEl = null;
      dragging = false;
      activeNodeId = null;
    }
    function onKeyDown(ev) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        close();
        return;
      }
      if (!imgEl) return;
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        step(-1);
        return;
      }
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        step(1);
        return;
      }
      if (ev.key === "0") {
        ev.preventDefault();
        resetView();
        return;
      }
      if (ev.key === "+" || ev.key === "=") {
        ev.preventDefault();
        zoomBy(0.25);
        return;
      }
      if (ev.key === "-") {
        ev.preventDefault();
        zoomBy(-0.25);
      }
    }
    function open(assetId, nodeId) {
      const asset = hasOwn(store.project.assets, assetId) ? store.project.assets[assetId] : void 0;
      const url = assets.urlOf(assetId);
      if (!asset || !url) {
        toast.show("这个素材在当前会话里没有内容，无法预览", { kind: "warn" });
        return;
      }
      const kind = mediaKind(asset.mime);
      if (kind !== "image" && kind !== "video" && kind !== "audio") {
        toast.show("只支持预览图片、视频和音频", { kind: "warn" });
        return;
      }
      close();
      const isImage = kind === "image";
      const actions = [];
      let bodyContent;
      let hintText;
      if (isImage) {
        activeNodeId = nodeId ?? store.selection.nodeId;
        const node = activeNodeId ? store.findNode(activeNodeId) : null;
        list2 = [];
        if (node) {
          for (const ref of node.media) {
            const item = hasOwn(store.project.assets, ref.asset) ? store.project.assets[ref.asset] : void 0;
            if (item && mediaKind(item.mime) === "image" && assets.urlOf(ref.asset)) {
              list2.push(ref.asset);
            }
          }
        }
        if (!list2.includes(assetId)) {
          list2 = [assetId];
        }
        index = list2.indexOf(assetId);
        scale = 1;
        tx = 0;
        ty = 0;
        const caption = findCaption(activeNodeId, assetId);
        const imageNode = h("img", {
          class: "lightbox-image",
          src: url,
          alt: caption || asset.name,
          draggable: false,
          style: {
            "-webkit-user-drag": "none",
            "user-select": "none"
          },
          onwheel: (ev) => {
            ev.preventDefault();
            if (!imgEl) return;
            const delta = ev.deltaY > 0 ? -0.1 : 0.1;
            const rect = imgEl.getBoundingClientRect();
            zoomBy(delta, {
              x: ev.clientX - (rect.left + rect.width / 2),
              y: ev.clientY - (rect.top + rect.height / 2)
            });
          },
          onmousedown: (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            if (scale <= 1) return;
            dragging = true;
            startX = ev.clientX - tx;
            startY = ev.clientY - ty;
            if (imgEl) imgEl.style.cursor = "grabbing";
          },
          ondragstart: (ev) => {
            ev.preventDefault();
          },
          ondblclick: (ev) => {
            ev.preventDefault();
            if (scale === 1) zoomBy(1);
            else resetView();
          }
        });
        imageNode.draggable = false;
        imgEl = imageNode;
        bodyContent = imageNode;
        actions.push(
          h(
            "a",
            {
              class: "btn btn-small",
              href: url,
              target: "_blank",
              rel: "noopener",
              title: "在新标签页打开这张图片"
            },
            "在新标签页打开"
          ),
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              title: "缩小（-）",
              onclick: () => zoomBy(-0.25)
            },
            "－"
          ),
          h("span", { class: "player-zoom-label" }, "100%"),
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              title: "放大（+）",
              onclick: () => zoomBy(0.25)
            },
            "＋"
          ),
          h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              title: "回到适应窗口（0）",
              onclick: resetView
            },
            "适应"
          )
        );
        hintText = buildImageHint(caption);
      } else {
        bodyContent = [
          kind === "audio" ? h("span", { class: "player-audio-icon", "aria-hidden": "true" }, "♪") : null,
          h(kind, {
            class: "player-media",
            src: url,
            controls: true,
            autoplay: true,
            preload: "metadata"
          })
        ];
        hintText = "按 Esc 或点空白处关闭；播放进度不会保存。";
      }
      actions.push(
        h(
          "button",
          {
            class: "btn btn-small",
            type: "button",
            onclick: close
          },
          "关闭"
        )
      );
      const container = h(
        "div",
        {
          class: "overlay",
          onmousedown: (ev) => {
            if (ev.target === overlay) close();
          }
        },
        h(
          "div",
          {
            class: `dialog dialog-player is-${kind}${isImage ? " dialog-lightbox" : ""}`,
            role: "dialog",
            "aria-modal": "true"
          },
          [
            h("div", { class: "player-head" }, [
              h("div", { class: "player-head-main" }, [
                h("span", { class: "player-kind" }, KIND_LABEL3[kind]),
                h("h2", { class: "dialog-title", title: asset.name }, asset.name)
              ]),
              h("div", { class: "player-head-actions" }, actions)
            ]),
            bodyContent,
            h("p", { class: "dialog-hint" }, hintText)
          ]
        )
      );
      overlay = container;
      document.body.appendChild(container);
      document.addEventListener("keydown", onKeyDown, true);
      if (isImage) {
        dragging = false;
        labelEl = container.querySelector(".player-zoom-label");
        const onMouseMove = (ev) => {
          if (!dragging) return;
          tx = ev.clientX - startX;
          ty = ev.clientY - startY;
          applyTransform();
        };
        const onMouseUp = () => {
          if (!dragging) return;
          dragging = false;
          if (imgEl) imgEl.style.cursor = scale > 1 ? "grab" : "zoom-in";
        };
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
        dragCleanup = () => {
          document.removeEventListener("mousemove", onMouseMove);
          document.removeEventListener("mouseup", onMouseUp);
        };
        applyTransform();
      } else {
        const media = container.querySelector(".player-media");
        if (media && typeof media.play === "function") {
          const playPromise = media.play();
          if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(() => {
            });
          }
        }
      }
    }
    return {
      open,
      close,
      get isOpen() {
        return Boolean(overlay);
      },
      destroy: close
    };
  }

  // src/ui/features/print/png-canvas.ts
  var LOGICAL_WIDTH = 856;
  var MARGIN_X = 48;
  var MARGIN_Y = 48;
  var CONTENT_WIDTH = LOGICAL_WIDTH - MARGIN_X * 2;
  var INDENT_STEP = 24;
  var MAX_INDENT_DEPTH = 14;
  var DOT_RADIUS = 4.5;
  var DOT_OFFSET_X = 8;
  var TEXT_OFFSET_X = 22;
  var RAIL_WIDTH = 2;
  var THUMB_MAX_W = 196;
  var THUMB_MAX_H = 136;
  var THUMB_GAP = 12;
  var MISSING_BOX_W = 196;
  var MISSING_BOX_H = 96;
  var MAX_SIDE = 16e3;
  var MAX_PIXELS = 6e7;
  var DEFAULT_SCALE = 2;
  var MIN_SCALE3 = 0.5;
  var MAX_DECODE_CONCURRENCY = 4;
  var LINK_TYPE_LABEL = {
    web: "网页",
    node: "节点",
    axis: "时间轴",
    file: "本地文件"
  };
  function toBlobPart4(bytes) {
    if (bytes.buffer instanceof ArrayBuffer) {
      return bytes;
    }
    return bytes.slice();
  }
  async function waitForFontsReady() {
    try {
      if (typeof document !== "undefined" && document.fonts?.ready) {
        await document.fonts.ready;
      }
    } catch {
    }
  }
  function readCssVar(name) {
    if (typeof document === "undefined" || typeof getComputedStyle !== "function") {
      return "";
    }
    try {
      return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    } catch {
      return "";
    }
  }
  function parsePositiveNumber(raw, fallback) {
    if (!raw) return fallback;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
  function resolveFontFamily(role, getFontFamilyForRole) {
    if (getFontFamilyForRole) {
      const family = getFontFamilyForRole(role).trim();
      if (family) return family;
    }
    const fromVar = readCssVar(`--${role}-font`) || readCssVar(`--typo-${role}-font`);
    if (fromVar) return fromVar;
    return DEFAULT_FONT_STACK;
  }
  function resolveEffectiveTypography(opts) {
    let roles;
    if (opts.getTypography) {
      roles = opts.getTypography();
    } else {
      roles = defaultTypography();
      const roleNames = ["ui", "title", "body", "time"];
      for (const role of roleNames) {
        const def2 = DEFAULT_TYPOGRAPHY[role];
        roles[role] = {
          fontId: "",
          size: parsePositiveNumber(readCssVar(`--${role}-size`), def2.size),
          weight: Math.round(parsePositiveNumber(readCssVar(`--${role}-weight`), def2.weight)),
          lineHeight: parsePositiveNumber(readCssVar(`--${role}-line`), def2.lineHeight)
        };
      }
    }
    const pt = computePrintTypographyPt(roles);
    const ptToPx = (ptValue) => Number.parseFloat(ptValue) * (96 / 72);
    const titleFamily = resolveFontFamily("title", opts.getFontFamilyForRole);
    const bodyFamily = resolveFontFamily("body", opts.getFontFamilyForRole);
    const timeFamily = resolveFontFamily("time", opts.getFontFamilyForRole);
    const nodeTitleSize = ptToPx(pt.title);
    const docTitleSize = nodeTitleSize * 1.73913;
    const axisTitleSize = nodeTitleSize * 1.130435;
    const bodySize = ptToPx(pt.body);
    const timeSize = ptToPx(pt.time);
    const docTitleWeight = Math.max(pt.titleWeight, 700);
    const metaSize = 13.33;
    const smallSize = 12.67;
    const captionSize = 12;
    return {
      docTitleFont: `${docTitleWeight} ${docTitleSize.toFixed(2)}px ${titleFamily}`,
      docTitleSize,
      docTitleLineHeight: pt.titleLineHeight,
      axisTitleFont: `${docTitleWeight} ${axisTitleSize.toFixed(2)}px ${titleFamily}`,
      axisTitleSize,
      axisTitleLineHeight: pt.titleLineHeight,
      nodeTitleFont: `${pt.titleWeight} ${nodeTitleSize.toFixed(2)}px ${titleFamily}`,
      nodeTitleSize,
      nodeTitleLineHeight: pt.titleLineHeight,
      bodyFont: `${pt.bodyWeight} ${bodySize.toFixed(2)}px ${bodyFamily}`,
      bodySize,
      bodyLineHeight: pt.bodyLineHeight,
      timeFont: `${pt.timeWeight} ${timeSize.toFixed(2)}px ${timeFamily}`,
      timeSize,
      timeLineHeight: pt.timeLineHeight,
      metaFont: `400 ${metaSize}px ${bodyFamily}`,
      metaSize,
      smallFont: `400 ${smallSize}px ${bodyFamily}`,
      smallSize,
      captionFont: `400 ${captionSize}px ${bodyFamily}`,
      captionSize
    };
  }
  function resolveInheritedNodeColor(store, nodeId) {
    const theme = store.viewState.theme;
    let cur = nodeId;
    let rootCandidate = nodeId;
    let guard = 0;
    while (cur && guard++ < 200) {
      const node = store.findNode(cur);
      if (!node) break;
      if (node.color) return node.color;
      const loc = store.locate(cur);
      if (!loc) break;
      rootCandidate = cur;
      if (loc.parentId === null) {
        if (loc.axisId) {
          const found = store.findAxis(loc.axisId);
          if (found) {
            const idx = found.axis.nodes.indexOf(rootCandidate);
            if (idx >= 0) return branchColor(idx, theme);
          }
        }
        return branchColor(0, theme);
      }
      cur = loc.parentId;
    }
    return branchColor(0, theme);
  }
  function readUint16BE(bytes, offset) {
    return (bytes[offset] ?? 0) << 8 | (bytes[offset + 1] ?? 0);
  }
  function readUint16LE(bytes, offset) {
    return (bytes[offset] ?? 0) | (bytes[offset + 1] ?? 0) << 8;
  }
  function readUint24LE(bytes, offset) {
    return (bytes[offset] ?? 0) | (bytes[offset + 1] ?? 0) << 8 | (bytes[offset + 2] ?? 0) << 16;
  }
  function readUint32BE(bytes, offset) {
    return (bytes[offset] ?? 0) * 16777216 + ((bytes[offset + 1] ?? 0) << 16 | (bytes[offset + 2] ?? 0) << 8 | (bytes[offset + 3] ?? 0));
  }
  function sniffImageDimensions(bytes) {
    const len = bytes.length;
    if (len < 10) return null;
    if (len >= 24 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10 && bytes[12] === 73 && bytes[13] === 72 && bytes[14] === 68 && bytes[15] === 82) {
      const width = readUint32BE(bytes, 16);
      const height = readUint32BE(bytes, 20);
      if (width > 0 && height > 0) return { width, height };
    }
    if (len >= 10 && bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 56 && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97) {
      const width = readUint16LE(bytes, 6);
      const height = readUint16LE(bytes, 8);
      if (width > 0 && height > 0) return { width, height };
    }
    if (len >= 4 && bytes[0] === 255 && bytes[1] === 216) {
      let i = 2;
      while (i + 3 < len) {
        if (bytes[i] !== 255) {
          i++;
          continue;
        }
        while (i < len && bytes[i] === 255) i++;
        if (i >= len) break;
        const marker = bytes[i];
        i++;
        if (marker === 216 || marker === 217 || marker === 1 || marker >= 208 && marker <= 215) {
          continue;
        }
        if (i + 1 >= len) break;
        const segLen = readUint16BE(bytes, i);
        if (segLen < 2 || i + segLen > len) break;
        const isSof = marker >= 192 && marker <= 195 || marker >= 197 && marker <= 199 || marker >= 201 && marker <= 203 || marker >= 205 && marker <= 207;
        if (isSof && segLen >= 7 && i + 6 < len) {
          const height = readUint16BE(bytes, i + 3);
          const width = readUint16BE(bytes, i + 5);
          if (width > 0 && height > 0) return { width, height };
          return null;
        }
        i += segLen;
      }
      return null;
    }
    if (len >= 30 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) {
      const b12 = bytes[12];
      const b13 = bytes[13];
      const b14 = bytes[14];
      const b15 = bytes[15];
      if (b12 === 86 && b13 === 80 && b14 === 56 && b15 === 88) {
        const width = 1 + readUint24LE(bytes, 24);
        const height = 1 + readUint24LE(bytes, 27);
        if (width > 0 && height > 0) return { width, height };
      }
      if (b12 === 86 && b13 === 80 && b14 === 56 && b15 === 76 && bytes[20] === 47) {
        const bits = (bytes[21] ?? 0) | (bytes[22] ?? 0) << 8 | (bytes[23] ?? 0) << 16 | (bytes[24] ?? 0) << 24;
        const width = 1 + (bits & 16383);
        const height = 1 + (bits >>> 14 & 16383);
        if (width > 0 && height > 0) return { width, height };
      }
      if (b12 === 86 && b13 === 80 && b14 === 56 && b15 === 32 && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42) {
        const width = readUint16LE(bytes, 26) & 16383;
        const height = readUint16LE(bytes, 28) & 16383;
        if (width > 0 && height > 0) return { width, height };
      }
    }
    return null;
  }
  function collectImageAssetIds(store, scope) {
    const imageIds = /* @__PURE__ */ new Set();
    const visitedNodes = /* @__PURE__ */ new Set();
    const stack = [];
    if (scope.mode === "subtree") {
      stack.push(scope.nodeId);
    } else {
      const page = store.findPage(scope.pageId) ?? store.activePage();
      const axes = scope.mode === "axes" ? page.axes.filter((axis) => scope.axisIds.includes(axis.id)) : page.axes;
      for (let a = axes.length - 1; a >= 0; a--) {
        const axis = axes[a];
        for (let i = axis.nodes.length - 1; i >= 0; i--) {
          const nid = axis.nodes[i];
          if (nid) stack.push(nid);
        }
      }
    }
    while (stack.length > 0) {
      const nodeId = stack.pop();
      if (visitedNodes.has(nodeId)) continue;
      visitedNodes.add(nodeId);
      const node = store.findNode(nodeId);
      if (!node) continue;
      for (const ref of node.media) {
        const asset = hasOwn(store.project.assets, ref.asset) ? store.project.assets[ref.asset] : void 0;
        if (asset && mediaKind(asset.mime) === "image") {
          imageIds.add(ref.asset);
        }
      }
      for (let c = node.children.length - 1; c >= 0; c--) {
        const cid = node.children[c];
        if (cid) stack.push(cid);
      }
    }
    return Array.from(imageIds);
  }
  function loadHtmlImage(src) {
    return new Promise((resolve) => {
      if (typeof Image === "undefined") {
        resolve(null);
        return;
      }
      const img = new Image();
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          done(img);
        } else {
          done(null);
        }
      };
      img.onerror = () => done(null);
      img.src = src;
      if (img.complete) {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          done(img);
        } else {
          done(null);
        }
      }
    });
  }
  async function decodeImageAsset(asset, bytes, url, tempUrls, targetMaxW, targetMaxH) {
    try {
      if (bytes && bytes.length > 0) {
        const mime = asset?.mime || "image/png";
        const blob = new Blob([toBlobPart4(bytes)], { type: mime });
        if (typeof createImageBitmap === "function") {
          const dims = sniffImageDimensions(bytes);
          const resizeOptions = dims ? (() => {
            const r = Math.min(1, targetMaxW / dims.width, targetMaxH / dims.height);
            return {
              resizeWidth: Math.max(1, Math.round(dims.width * r)),
              resizeHeight: Math.max(1, Math.round(dims.height * r)),
              resizeQuality: "high"
            };
          })() : {
            resizeWidth: targetMaxW,
            resizeHeight: targetMaxH,
            resizeQuality: "high"
          };
          try {
            const bitmap = await createImageBitmap(blob, resizeOptions);
            if (bitmap.width > 0 && bitmap.height > 0) {
              return {
                drawable: bitmap,
                width: bitmap.width,
                height: bitmap.height,
                bitmap
              };
            }
            bitmap.close();
          } catch {
            try {
              const bitmap = await createImageBitmap(blob);
              if (bitmap.width > 0 && bitmap.height > 0) {
                return {
                  drawable: bitmap,
                  width: bitmap.width,
                  height: bitmap.height,
                  bitmap
                };
              }
              bitmap.close();
            } catch {
            }
          }
        }
        const tempUrl = URL.createObjectURL(blob);
        tempUrls.push(tempUrl);
        const img = await loadHtmlImage(tempUrl);
        if (img) {
          return {
            drawable: img,
            width: img.naturalWidth,
            height: img.naturalHeight
          };
        }
      }
      if (url) {
        const img = await loadHtmlImage(url);
        if (img) {
          return {
            drawable: img,
            width: img.naturalWidth,
            height: img.naturalHeight
          };
        }
      }
    } catch {
      return null;
    }
    return null;
  }
  async function preloadImages(store, assets, scope, targetMaxW, targetMaxH) {
    const ids = collectImageAssetIds(store, scope);
    const map = /* @__PURE__ */ new Map();
    const bitmaps = [];
    const tempUrls = [];
    let nextIndex = 0;
    const workerCount = Math.min(MAX_DECODE_CONCURRENCY, ids.length);
    const workers = [];
    for (let w = 0; w < workerCount; w++) {
      workers.push(
        (async () => {
          while (nextIndex < ids.length) {
            const id = ids[nextIndex++];
            const asset = hasOwn(store.project.assets, id) ? store.project.assets[id] : void 0;
            const bytes = assets.bytesOf(id);
            const url = assets.urlOf(id);
            if (!bytes && !url) {
              map.set(id, null);
              continue;
            }
            const loaded = await decodeImageAsset(
              asset,
              bytes,
              url,
              tempUrls,
              targetMaxW,
              targetMaxH
            );
            if (loaded?.bitmap) {
              bitmaps.push(loaded.bitmap);
            }
            map.set(id, loaded);
          }
        })()
      );
    }
    await Promise.all(workers);
    const cleanup = () => {
      for (const bmp of bitmaps) {
        try {
          bmp.close();
        } catch {
        }
      }
      for (const u of tempUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {
        }
      }
    };
    return { map, cleanup };
  }
  function tokenizeLineForWrap(line) {
    const tokens = [];
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === " " || ch === "	") {
        let j = i + 1;
        while (j < line.length && (line[j] === " " || line[j] === "	")) j++;
        tokens.push(line.slice(i, j));
        i = j;
        continue;
      }
      if (/^[\x21-\x7e]$/.test(ch)) {
        let j = i + 1;
        while (j < line.length && /^[\x21-\x7e]$/.test(line[j])) j++;
        tokens.push(line.slice(i, j));
        i = j;
        continue;
      }
      const cp = line.codePointAt(i);
      const step = cp !== void 0 && cp > 65535 ? 2 : 1;
      tokens.push(line.slice(i, i + step));
      i += step;
    }
    return tokens;
  }
  function wrapText(ctx, text, maxWidth, font) {
    ctx.font = font;
    const paragraphs = String(text ?? "").split(/\r?\n/);
    const result = [];
    const safeMax = Math.max(40, maxWidth);
    for (const para of paragraphs) {
      if (para.length === 0) {
        result.push("");
        continue;
      }
      const tokens = tokenizeLineForWrap(para);
      let current2 = "";
      for (const token of tokens) {
        const isWhitespace = /^[ \t]+$/.test(token);
        if (!current2 && isWhitespace) {
          continue;
        }
        const candidate = current2 + token;
        if (ctx.measureText(candidate).width <= safeMax) {
          current2 = candidate;
          continue;
        }
        if (current2) {
          result.push(current2.replace(/[ \t]+$/, ""));
          current2 = "";
        }
        if (isWhitespace) {
          continue;
        }
        if (ctx.measureText(token).width <= safeMax) {
          current2 = token;
          continue;
        }
        let charBuf = "";
        for (const ch of Array.from(token)) {
          const nextBuf = charBuf + ch;
          if (charBuf && ctx.measureText(nextBuf).width > safeMax) {
            result.push(charBuf);
            charBuf = ch;
          } else {
            charBuf = nextBuf;
          }
        }
        current2 = charBuf;
      }
      if (current2 || result.length === 0) {
        result.push(current2.replace(/[ \t]+$/, ""));
      }
    }
    return result;
  }
  function measureLineWidth(ctx, text, font) {
    ctx.font = font;
    return ctx.measureText(text).width;
  }
  function layoutOutline(measureCtx, store, assets, images, typo, scope) {
    const vlines = [];
    const bgCmds = [];
    const fgCmds = [];
    const docTitleLinePx = Math.ceil(typo.docTitleSize * typo.docTitleLineHeight);
    const axisTitleLinePx = Math.ceil(typo.axisTitleSize * typo.axisTitleLineHeight);
    const nodeTitleLinePx = Math.ceil(typo.nodeTitleSize * typo.nodeTitleLineHeight);
    const bodyLinePx = Math.ceil(typo.bodySize * typo.bodyLineHeight);
    const timeLinePx = Math.ceil(typo.timeSize * typo.timeLineHeight);
    const metaLinePx = Math.ceil(typo.metaSize * 1.45);
    const smallLinePx = Math.ceil(typo.smallSize * 1.5);
    const captionLinePx = Math.ceil(typo.captionSize * 1.4);
    let y = MARGIN_Y;
    const page = store.findPage(scope.pageId) ?? store.activePage();
    const axes = scope.mode === "axes" ? page.axes.filter((axis) => scope.axisIds.includes(axis.id)) : page.axes;
    const projectTitle = store.project.meta.title || "未命名项目";
    const docTitleLines = wrapText(measureCtx, projectTitle, CONTENT_WIDTH, typo.docTitleFont);
    fgCmds.push({
      kind: "text",
      x: MARGIN_X,
      y,
      lines: docTitleLines,
      font: typo.docTitleFont,
      color: "#2b2b2b",
      lineHeightPx: docTitleLinePx
    });
    y += docTitleLines.length * docTitleLinePx + 6;
    const metaText = scope.mode === "axes" ? `${page.title || "未命名页面"} · 已选 ${axes.length} 条时间轴` : page.title || "未命名页面";
    const metaLines = wrapText(measureCtx, metaText, CONTENT_WIDTH, typo.metaFont);
    fgCmds.push({
      kind: "text",
      x: MARGIN_X,
      y,
      lines: metaLines,
      font: typo.metaFont,
      color: "#6a6a6a",
      lineHeightPx: metaLinePx
    });
    y += metaLines.length * metaLinePx + 14;
    bgCmds.push({
      kind: "hline",
      x1: MARGIN_X,
      x2: LOGICAL_WIDTH - MARGIN_X,
      y,
      color: "#e2e2e2",
      width: 1
    });
    y += 22;
    const visitedNodes = /* @__PURE__ */ new Set();
    const layoutNode = (rootId, rootDepth, rootInheritedColor) => {
      const stack = [
        {
          phase: "enter",
          nodeId: rootId,
          depth: rootDepth,
          inheritedColor: rootInheritedColor,
          parentExit: null
        }
      ];
      while (stack.length > 0) {
        const frame = stack.pop();
        if (frame.phase === "exit") {
          if (frame.firstDotY !== null && frame.lastDotY !== null) {
            const childIndent = Math.min(frame.depth + 1, MAX_INDENT_DEPTH);
            const childRailX = MARGIN_X + childIndent * INDENT_STEP + DOT_OFFSET_X;
            vlines.push({
              kind: "vline",
              x: childRailX,
              y1: Math.min(frame.childrenStartY, frame.firstDotY),
              y2: Math.max(frame.lastDotY, y - 10),
              color: frame.color,
              width: RAIL_WIDTH
            });
          }
          continue;
        }
        if (visitedNodes.has(frame.nodeId)) continue;
        const node = store.findNode(frame.nodeId);
        if (!node) continue;
        visitedNodes.add(frame.nodeId);
        const depth = frame.depth;
        const color = node.color || frame.inheritedColor;
        const indentDepth = Math.min(depth, MAX_INDENT_DEPTH);
        const baseX = MARGIN_X + indentDepth * INDENT_STEP;
        const contentX = baseX + TEXT_OFFSET_X;
        const contentW = Math.max(180, LOGICAL_WIDTH - MARGIN_X - contentX);
        const dotCenterX = baseX + DOT_OFFSET_X;
        const dotCenterY = y + nodeTitleLinePx * 0.5;
        bgCmds.push({
          kind: "dot",
          cx: dotCenterX,
          cy: dotCenterY,
          radius: DOT_RADIUS,
          color
        });
        if (frame.parentExit) {
          if (frame.parentExit.firstDotY === null) frame.parentExit.firstDotY = dotCenterY;
          frame.parentExit.lastDotY = dotCenterY;
        }
        const titleText = node.title || "未命名节点";
        const titleLines = wrapText(measureCtx, titleText, contentW, typo.nodeTitleFont);
        fgCmds.push({
          kind: "text",
          x: contentX,
          y,
          lines: titleLines,
          font: typo.nodeTitleFont,
          color: "#2b2b2b",
          lineHeightPx: nodeTitleLinePx
        });
        const titleBottomY = y + titleLines.length * nodeTitleLinePx;
        const timeText = node.time.trim();
        if (timeText) {
          const padX = 7;
          const padY = 2;
          const timeTextW = measureLineWidth(measureCtx, timeText, typo.timeFont);
          const pillW = Math.min(contentW, Math.ceil(timeTextW + padX * 2));
          const pillH = Math.ceil(typo.timeSize * typo.timeLineHeight) + padY * 2;
          const lastLineText = titleLines[titleLines.length - 1] ?? "";
          const lastLineW = measureLineWidth(measureCtx, lastLineText, typo.nodeTitleFont);
          const gap = 10;
          if (lastLineW + gap + pillW <= contentW) {
            const lastRowY = y + (titleLines.length - 1) * nodeTitleLinePx;
            const pillY = lastRowY + Math.max(0, (nodeTitleLinePx - pillH) * 0.5);
            fgCmds.push({
              kind: "pill",
              x: contentX + lastLineW + gap,
              y: pillY,
              width: pillW,
              height: pillH,
              text: timeText,
              font: typo.timeFont,
              textColor: "#6a6a6a",
              borderColor: "#e2e2e2",
              padX,
              padY
            });
            y = Math.max(titleBottomY, pillY + pillH);
          } else {
            const pillY = titleBottomY + 4;
            fgCmds.push({
              kind: "pill",
              x: contentX,
              y: pillY,
              width: pillW,
              height: pillH,
              text: timeText,
              font: typo.timeFont,
              textColor: "#6a6a6a",
              borderColor: "#e2e2e2",
              padX,
              padY
            });
            y = pillY + pillH;
          }
        } else {
          y = titleBottomY;
        }
        if (node.body) {
          y += 4;
          const bodyLines = wrapText(measureCtx, node.body, contentW, typo.bodyFont);
          fgCmds.push({
            kind: "text",
            x: contentX,
            y,
            lines: bodyLines,
            font: typo.bodyFont,
            color: "#3f3f3f",
            lineHeightPx: bodyLinePx
          });
          y += bodyLines.length * bodyLinePx;
        }
        if (node.media.length > 0) {
          const visualCards = [];
          const avLines = [];
          for (const ref of node.media) {
            const asset = hasOwn(store.project.assets, ref.asset) ? store.project.assets[ref.asset] : void 0;
            const kind = asset ? mediaKind(asset.mime) : "other";
            if (kind === "image") {
              const loaded = images.get(ref.asset) ?? null;
              if (loaded) {
                const fitScale = loaded.width > THUMB_MAX_W || loaded.height > THUMB_MAX_H ? Math.min(THUMB_MAX_W / loaded.width, THUMB_MAX_H / loaded.height) : Math.min(THUMB_MAX_W / loaded.width, THUMB_MAX_H / loaded.height, 1);
                const drawW = Math.max(24, Math.round(loaded.width * fitScale));
                const drawH = Math.max(24, Math.round(loaded.height * fitScale));
                const captionLines = ref.caption ? wrapText(measureCtx, ref.caption, drawW, typo.captionFont) : [];
                const capH = captionLines.length > 0 ? 4 + captionLines.length * captionLinePx : 0;
                visualCards.push({
                  width: drawW,
                  boxHeight: drawH,
                  captionLines,
                  totalHeight: drawH + capH,
                  draw: (cardX, cardY) => {
                    fgCmds.push({
                      kind: "image",
                      x: cardX,
                      y: cardY,
                      width: drawW,
                      height: drawH,
                      drawable: loaded.drawable
                    });
                    if (captionLines.length > 0) {
                      fgCmds.push({
                        kind: "text",
                        x: cardX,
                        y: cardY + drawH + 4,
                        lines: captionLines,
                        font: typo.captionFont,
                        color: "#6a6a6a",
                        lineHeightPx: captionLinePx
                      });
                    }
                  }
                });
              } else {
                const boxW = Math.min(MISSING_BOX_W, contentW);
                const boxH = MISSING_BOX_H;
                const labelText = `素材未关联：${asset?.name || ref.asset}`;
                const missingLines = wrapText(measureCtx, labelText, boxW - 16, typo.captionFont);
                const captionLines = ref.caption ? wrapText(measureCtx, ref.caption, boxW, typo.captionFont) : [];
                const capH = captionLines.length > 0 ? 4 + captionLines.length * captionLinePx : 0;
                visualCards.push({
                  width: boxW,
                  boxHeight: boxH,
                  captionLines,
                  totalHeight: boxH + capH,
                  draw: (cardX, cardY) => {
                    fgCmds.push({
                      kind: "missing",
                      x: cardX,
                      y: cardY,
                      width: boxW,
                      height: boxH,
                      lines: missingLines,
                      font: typo.captionFont,
                      lineHeightPx: captionLinePx
                    });
                    if (captionLines.length > 0) {
                      fgCmds.push({
                        kind: "text",
                        x: cardX,
                        y: cardY + boxH + 4,
                        lines: captionLines,
                        font: typo.captionFont,
                        color: "#6a6a6a",
                        lineHeightPx: captionLinePx
                      });
                    }
                  }
                });
              }
            } else {
              const icon = kind === "video" ? "▶ 视频" : kind === "audio" ? "♪ 音频" : "▢ 素材";
              const linked = Boolean(assets.urlOf(ref.asset) || assets.bytesOf(ref.asset));
              const status = linked ? "" : "（未关联）";
              const cap = ref.caption ? ` — ${ref.caption}` : "";
              avLines.push({
                text: `${icon}：${asset ? asset.name : ref.asset}${status}${cap}`,
                isVideo: kind === "video"
              });
            }
          }
          if (visualCards.length > 0) {
            y += 8;
            let rowX = contentX;
            let rowMaxH = 0;
            for (const card of visualCards) {
              if (rowX > contentX && rowX + card.width > contentX + contentW) {
                y += rowMaxH + THUMB_GAP;
                rowX = contentX;
                rowMaxH = 0;
              }
              card.draw(rowX, y);
              rowX += card.width + THUMB_GAP;
              rowMaxH = Math.max(rowMaxH, card.totalHeight);
            }
            y += rowMaxH;
          }
          if (avLines.length > 0) {
            y += 6;
            for (const item of avLines) {
              const lines = wrapText(measureCtx, item.text, contentW - 16, typo.smallFont);
              const itemH = lines.length * smallLinePx + 8;
              bgCmds.push({
                kind: "pill",
                x: contentX,
                y,
                width: contentW,
                height: itemH,
                text: "",
                font: typo.smallFont,
                textColor: "#555555",
                borderColor: "#e2e2e2",
                fillColor: item.isVideo ? "#f5f6f8" : "#fafafa",
                padX: 8,
                padY: 4
              });
              fgCmds.push({
                kind: "text",
                x: contentX + 8,
                y: y + 4,
                lines,
                font: typo.smallFont,
                color: "#4a4a4a",
                lineHeightPx: smallLinePx
              });
              y += itemH + 4;
            }
            y -= 4;
          }
        }
        if (node.links.length > 0) {
          y += 6;
          for (const link2 of node.links) {
            const text = `• ${link2.label || describeLink(store.content, link2)}（${LINK_TYPE_LABEL[link2.type]}）`;
            const lines = wrapText(measureCtx, text, contentW, typo.smallFont);
            fgCmds.push({
              kind: "text",
              x: contentX,
              y,
              lines,
              font: typo.smallFont,
              color: "#6a6a6a",
              lineHeightPx: smallLinePx
            });
            y += lines.length * smallLinePx + 2;
          }
        }
        y += 12;
        if (node.children.length > 0) {
          const exitFrame = {
            phase: "exit",
            depth,
            color,
            childrenStartY: y,
            firstDotY: null,
            lastDotY: null
          };
          stack.push(exitFrame);
          for (let i = node.children.length - 1; i >= 0; i--) {
            const cid = node.children[i];
            if (cid) {
              stack.push({
                phase: "enter",
                nodeId: cid,
                depth: depth + 1,
                inheritedColor: color,
                parentExit: exitFrame
              });
            }
          }
        }
      }
    };
    if (scope.mode === "subtree") {
      const rootNode = store.findNode(scope.nodeId);
      if (!rootNode) {
        const emptyLines = wrapText(measureCtx, "（选中的节点已不存在）", CONTENT_WIDTH, typo.metaFont);
        fgCmds.push({
          kind: "text",
          x: MARGIN_X,
          y,
          lines: emptyLines,
          font: typo.metaFont,
          color: "#9c9c9c",
          lineHeightPx: metaLinePx
        });
        y += emptyLines.length * metaLinePx + 12;
      } else {
        const rootColor = rootNode.color || resolveInheritedNodeColor(store, scope.nodeId);
        layoutNode(scope.nodeId, 0, rootColor);
      }
    } else if (axes.length === 0) {
      const emptyLines = wrapText(measureCtx, "（没有可导出的时间轴）", CONTENT_WIDTH, typo.metaFont);
      fgCmds.push({
        kind: "text",
        x: MARGIN_X,
        y,
        lines: emptyLines,
        font: typo.metaFont,
        color: "#9c9c9c",
        lineHeightPx: metaLinePx
      });
      y += emptyLines.length * metaLinePx + 12;
    } else {
      for (const axis of axes) {
        const axisTitle = axis.title || "未命名时间轴";
        const axisLines = wrapText(measureCtx, axisTitle, CONTENT_WIDTH, typo.axisTitleFont);
        fgCmds.push({
          kind: "text",
          x: MARGIN_X,
          y,
          lines: axisLines,
          font: typo.axisTitleFont,
          color: "#2b2b2b",
          lineHeightPx: axisTitleLinePx
        });
        y += axisLines.length * axisTitleLinePx + 10;
        if (axis.nodes.length === 0) {
          const emptyLines = wrapText(measureCtx, "（这条时间轴还没有节点）", CONTENT_WIDTH, typo.metaFont);
          fgCmds.push({
            kind: "text",
            x: MARGIN_X,
            y,
            lines: emptyLines,
            font: typo.metaFont,
            color: "#9c9c9c",
            lineHeightPx: metaLinePx
          });
          y += emptyLines.length * metaLinePx + 18;
        } else {
          for (let i = 0; i < axis.nodes.length; i++) {
            layoutNode(axis.nodes[i], 0, branchColor(i, store.viewState.theme));
          }
          y += 14;
        }
      }
    }
    const logicalHeight = Math.max(240, Math.ceil(y + MARGIN_Y - 12));
    return {
      logicalWidth: LOGICAL_WIDTH,
      logicalHeight,
      vlines,
      bgCmds,
      fgCmds
    };
  }
  function drawRoundedRectPath(ctx, x, y, w, h2, r) {
    const radius = Math.min(r, w / 2, h2 / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h2 - radius);
    ctx.quadraticCurveTo(x + w, y + h2, x + w - radius, y + h2);
    ctx.lineTo(x + radius, y + h2);
    ctx.quadraticCurveTo(x, y + h2, x, y + h2 - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
  function paintCommand(ctx, cmd) {
    switch (cmd.kind) {
      case "vline": {
        ctx.save();
        ctx.strokeStyle = cmd.color;
        ctx.lineWidth = cmd.width;
        ctx.beginPath();
        ctx.moveTo(cmd.x, cmd.y1);
        ctx.lineTo(cmd.x, cmd.y2);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case "hline": {
        ctx.save();
        ctx.strokeStyle = cmd.color;
        ctx.lineWidth = cmd.width;
        ctx.beginPath();
        ctx.moveTo(cmd.x1, cmd.y);
        ctx.lineTo(cmd.x2, cmd.y);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case "dot": {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cmd.cx, cmd.cy, cmd.radius, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = cmd.color;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case "text": {
        ctx.save();
        ctx.font = cmd.font;
        ctx.fillStyle = cmd.color;
        ctx.textBaseline = "top";
        for (let i = 0; i < cmd.lines.length; i++) {
          const line = cmd.lines[i];
          if (line) {
            ctx.fillText(line, cmd.x, cmd.y + i * cmd.lineHeightPx);
          }
        }
        ctx.restore();
        break;
      }
      case "pill": {
        ctx.save();
        drawRoundedRectPath(ctx, cmd.x, cmd.y, cmd.width, cmd.height, 3);
        if (cmd.fillColor) {
          ctx.fillStyle = cmd.fillColor;
          ctx.fill();
        }
        ctx.strokeStyle = cmd.borderColor;
        ctx.lineWidth = 1;
        ctx.stroke();
        if (cmd.text) {
          ctx.font = cmd.font;
          ctx.fillStyle = cmd.textColor;
          ctx.textBaseline = "top";
          ctx.fillText(cmd.text, cmd.x + cmd.padX, cmd.y + cmd.padY, Math.max(10, cmd.width - cmd.padX * 2));
        }
        ctx.restore();
        break;
      }
      case "image": {
        ctx.save();
        ctx.drawImage(cmd.drawable, cmd.x, cmd.y, cmd.width, cmd.height);
        ctx.strokeStyle = "#ececec";
        ctx.lineWidth = 1;
        ctx.strokeRect(cmd.x + 0.5, cmd.y + 0.5, cmd.width - 1, cmd.height - 1);
        ctx.restore();
        break;
      }
      case "missing": {
        ctx.save();
        ctx.fillStyle = "#fafafa";
        ctx.fillRect(cmd.x, cmd.y, cmd.width, cmd.height);
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "#d9d9d9";
        ctx.lineWidth = 1;
        ctx.strokeRect(cmd.x + 0.5, cmd.y + 0.5, cmd.width - 1, cmd.height - 1);
        ctx.setLineDash([]);
        ctx.font = cmd.font;
        ctx.fillStyle = "#9c9c9c";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const totalTextH = cmd.lines.length * cmd.lineHeightPx;
        const startY = cmd.y + Math.max(6, (cmd.height - totalTextH) * 0.5);
        const centerX = cmd.x + cmd.width * 0.5;
        for (let i = 0; i < cmd.lines.length; i++) {
          const line = cmd.lines[i];
          if (line) {
            ctx.fillText(line, centerX, startY + i * cmd.lineHeightPx, cmd.width - 12);
          }
        }
        ctx.restore();
        break;
      }
    }
  }
  function clampScale3(requestedScale, logicalWidth, logicalHeight) {
    let scale = typeof requestedScale === "number" && Number.isFinite(requestedScale) && requestedScale > 0 ? requestedScale : DEFAULT_SCALE;
    const limit = Math.min(
      MAX_SIDE / logicalWidth,
      MAX_SIDE / logicalHeight,
      Math.sqrt(MAX_PIXELS / (logicalWidth * logicalHeight))
    );
    if (limit < MIN_SCALE3) {
      throw new Error(
        "当前导出内容过高，缩至最小倍率仍超出单张 PNG 的 16000 像素上限，请缩小导出范围或改用打印分页导出 PDF"
      );
    }
    if (limit < scale) {
      scale = Math.floor(limit * 100) / 100;
    }
    return scale;
  }
  async function exportOutlineToPng(opts) {
    await waitForFontsReady();
    const typo = resolveEffectiveTypography(opts);
    const requestedScale = typeof opts.scale === "number" && Number.isFinite(opts.scale) && opts.scale > 0 ? opts.scale : DEFAULT_SCALE;
    const decodeScale = Math.max(1, Math.min(DEFAULT_SCALE, requestedScale));
    const targetMaxW = Math.ceil(THUMB_MAX_W * decodeScale);
    const targetMaxH = Math.ceil(THUMB_MAX_H * decodeScale);
    const { map: images, cleanup } = await preloadImages(
      opts.store,
      opts.assets,
      opts.scope,
      targetMaxW,
      targetMaxH
    );
    try {
      const measureCanvas = document.createElement("canvas");
      const measureCtx = measureCanvas.getContext("2d");
      if (!measureCtx) {
        throw new Error("无法创建 Canvas 2D 测量上下文");
      }
      const layout = layoutOutline(
        measureCtx,
        opts.store,
        opts.assets,
        images,
        typo,
        opts.scope
      );
      const actualScale = clampScale3(opts.scale, layout.logicalWidth, layout.logicalHeight);
      const pixelWidth = Math.max(1, Math.round(layout.logicalWidth * actualScale));
      const pixelHeight = Math.max(1, Math.round(layout.logicalHeight * actualScale));
      const canvas = document.createElement("canvas");
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("无法创建 Canvas 2D 绘图上下文");
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, pixelWidth, pixelHeight);
      ctx.setTransform(actualScale, 0, 0, actualScale, 0, 0);
      for (const cmd of layout.vlines) paintCommand(ctx, cmd);
      for (const cmd of layout.bgCmds) paintCommand(ctx, cmd);
      for (const cmd of layout.fgCmds) paintCommand(ctx, cmd);
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((out) => {
          if (out) resolve(out);
          else reject(new Error("生成 PNG 图片失败"));
        }, "image/png");
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const fileName = `${safeFileName(opts.store.project.meta.title)}.png`;
      return {
        blob,
        bytes,
        width: pixelWidth,
        height: pixelHeight,
        scale: actualScale,
        fileName
      };
    } finally {
      cleanup();
    }
  }
  async function downloadOutlinePng(opts) {
    const result = await exportOutlineToPng(opts);
    const url = URL.createObjectURL(result.blob);
    const link2 = document.createElement("a");
    link2.href = url;
    link2.download = result.fileName;
    document.body.appendChild(link2);
    link2.click();
    document.body.removeChild(link2);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 2e3);
    return result;
  }

  // src/ui/features/print/print-view.ts
  var KIND_LABEL4 = {
    image: "图片",
    video: "视频",
    audio: "音频",
    other: "素材"
  };
  var KIND_ICON3 = {
    image: "▢",
    video: "▶",
    audio: "♪",
    other: "?"
  };
  var LINK_TYPE_LABEL2 = {
    web: "网页",
    node: "节点",
    axis: "时间轴",
    file: "本地文件"
  };
  function renderMediaFigure(store, assets, ref) {
    const asset = hasOwn(store.project.assets, ref.asset) ? store.project.assets[ref.asset] : void 0;
    const url = assets.urlOf(ref.asset);
    const kind = asset ? mediaKind(asset.mime) : "other";
    const figure = h("figure", { class: "print-figure" });
    if (url && kind === "image") {
      figure.appendChild(
        h("img", {
          src: url,
          alt: ref.caption || asset?.name || "",
          dataset: { assetId: ref.asset }
        })
      );
    } else if (kind === "image") {
      figure.appendChild(
        h("div", { class: "print-missing" }, `素材未关联：${asset?.name || ref.asset}`)
      );
    } else {
      const label = `${KIND_ICON3[kind]} ${asset ? asset.name : "素材"}（${url ? KIND_LABEL4[kind] : "未关联"}）`;
      figure.appendChild(h("div", { class: "print-missing" }, label));
    }
    if (ref.caption) {
      figure.appendChild(h("figcaption", null, ref.caption));
    }
    return figure;
  }
  function createPrintNodeElement(store, assets, node, color) {
    return h(
      "li",
      {
        class: "print-node",
        style: { "--branch": color }
      },
      [
        h("div", { class: "print-node-head" }, [
          h("span", { class: "print-dot" }),
          h("span", { class: "print-node-title" }, node.title || "未命名节点"),
          node.time ? h("span", { class: "print-node-time" }, node.time) : null
        ]),
        node.body ? h("div", { class: "print-node-body" }, node.body) : null,
        node.media.length > 0 ? h(
          "div",
          { class: "print-figures" },
          node.media.map((ref) => renderMediaFigure(store, assets, ref))
        ) : null,
        node.links.length > 0 ? h(
          "ul",
          { class: "print-links" },
          node.links.map(
            (link2) => h(
              "li",
              null,
              `${link2.label || describeLink(store.content, link2)}（${LINK_TYPE_LABEL2[link2.type]}）`
            )
          )
        ) : null
      ]
    );
  }
  function renderOutlineNode(store, assets, rootId, rootInheritedColor, visited) {
    let rootEl = null;
    const stack = [
      { nodeId: rootId, inheritedColor: rootInheritedColor, parentHolder: null }
    ];
    while (stack.length > 0) {
      const frame = stack.pop();
      if (visited.has(frame.nodeId)) continue;
      const node = store.findNode(frame.nodeId);
      if (!node) continue;
      visited.add(frame.nodeId);
      const color = node.color || frame.inheritedColor;
      const item = createPrintNodeElement(store, assets, node, color);
      if (frame.parentHolder) {
        if (!frame.parentHolder.list) {
          frame.parentHolder.list = h("ol", { class: "print-children" });
          frame.parentHolder.parentItem.appendChild(frame.parentHolder.list);
        }
        frame.parentHolder.list.appendChild(item);
      } else {
        rootEl = item;
      }
      if (node.children.length > 0) {
        const holder = { parentItem: item, list: null };
        for (let i = node.children.length - 1; i >= 0; i--) {
          const cid = node.children[i];
          if (cid) {
            stack.push({ nodeId: cid, inheritedColor: color, parentHolder: holder });
          }
        }
      }
    }
    return rootEl;
  }
  function renderOutlineAxis(store, assets, axis, visited) {
    const nodes = axis.nodes.map(
      (nid, idx) => renderOutlineNode(store, assets, nid, branchColor(idx, store.viewState.theme), visited)
    ).filter((el) => el !== null);
    return h("section", { class: "print-axis" }, [
      h("h2", { class: "print-axis-title" }, axis.title || "未命名时间轴"),
      nodes.length > 0 ? h("ol", { class: "print-nodes" }, nodes) : h("p", { class: "print-empty" }, "（这条时间轴还没有节点）")
    ]);
  }
  function renderPrintOutline(container, store, assets, scope) {
    const effectiveScope = scope ?? {
      mode: "page",
      pageId: store.activePage().id
    };
    const page = store.findPage(effectiveScope.pageId) ?? store.activePage();
    const visited = /* @__PURE__ */ new Set();
    clear(container);
    if (effectiveScope.mode === "subtree") {
      container.appendChild(
        h("header", { class: "print-header" }, [
          h("h1", { class: "print-title" }, store.project.meta.title || "未命名项目"),
          h("div", { class: "print-meta" }, page.title || "未命名页面")
        ])
      );
      const rootNode = store.findNode(effectiveScope.nodeId);
      if (!rootNode) {
        container.appendChild(h("p", { class: "print-empty" }, "（选中的节点已不存在）"));
        return;
      }
      const rootColor = rootNode.color || resolveInheritedNodeColor(store, effectiveScope.nodeId);
      const rendered = renderOutlineNode(store, assets, effectiveScope.nodeId, rootColor, visited);
      if (rendered) {
        container.appendChild(h("ol", { class: "print-nodes print-root" }, rendered));
      }
      return;
    }
    const axes = effectiveScope.mode === "axes" ? page.axes.filter((axis) => effectiveScope.axisIds.includes(axis.id)) : page.axes;
    const metaText = effectiveScope.mode === "axes" ? `${page.title || "未命名页面"} · 已选 ${axes.length} 条时间轴` : page.title || "未命名页面";
    container.appendChild(
      h("header", { class: "print-header" }, [
        h("h1", { class: "print-title" }, store.project.meta.title || "未命名项目"),
        h("div", { class: "print-meta" }, metaText)
      ])
    );
    if (axes.length === 0) {
      container.appendChild(h("p", { class: "print-empty" }, "（没有可打印的时间轴）"));
      return;
    }
    for (const axis of axes) {
      container.appendChild(renderOutlineAxis(store, assets, axis, visited));
    }
  }
  async function waitForFontsReady2() {
    try {
      if (typeof document !== "undefined" && document.fonts?.ready) {
        await document.fonts.ready;
      }
    } catch {
    }
  }
  function createPrintFeature(opts) {
    const { store, assets, dialog, toast, getTypography, getFontFamilyForRole } = opts;
    const printPreview = document.getElementById("print-preview");
    const printRoot = document.getElementById("print-root");
    const btnPrintBack = document.getElementById("btn-print-back");
    const btnPrintPng = document.getElementById("btn-print-png");
    const btnPrintGo = document.getElementById("btn-print-go");
    let currentScope2 = null;
    let exportingPng = false;
    let destroyed = false;
    function isOpen() {
      return Boolean(printPreview && !printPreview.hidden);
    }
    async function askPrintScope() {
      const page = store.activePage();
      const sel = store.selection;
      const singleNodeId = sel.nodeIds.length === 1 && sel.nodeId && store.findNode(sel.nodeId) ? sel.nodeId : null;
      const singleNode = singleNodeId ? store.findNode(singleNodeId) : null;
      const scopeState = { mode: "page" };
      const pickedAxes = /* @__PURE__ */ new Map();
      for (const axis of page.axes) {
        pickedAxes.set(axis.id, true);
      }
      let primaryBtn = null;
      const selectedAxisIds = () => page.axes.filter((axis) => pickedAxes.get(axis.id) === true).map((axis) => axis.id);
      const syncPrimaryDisabled = () => {
        if (!primaryBtn) return;
        primaryBtn.disabled = scopeState.mode === "axes" && selectedAxisIds().length === 0;
      };
      const makeRadio = (value, label, checked) => h("label", { class: "check" }, [
        h("input", {
          type: "radio",
          name: "print-scope",
          value,
          checked,
          onchange: () => {
            scopeState.mode = value;
            syncPrimaryDisabled();
          }
        }),
        h("span", null, label)
      ]);
      const axisCheckboxes = page.axes.map(
        (axis) => h("label", { class: "check" }, [
          h("input", {
            type: "checkbox",
            checked: true,
            onchange: (ev) => {
              const target = ev.target;
              pickedAxes.set(axis.id, Boolean(target?.checked));
              syncPrimaryDisabled();
            }
          }),
          h("span", null, `${axis.title || "未命名时间轴"}（${axis.nodes.length} 个顶层节点）`)
        ])
      );
      const nodeRadio = singleNode ? makeRadio(
        "node",
        `只导出选中的节点「${singleNode.title || "未命名节点"}」及其子节点`,
        false
      ) : null;
      const result = await dialog.open({
        title: "打印视图",
        wide: true,
        content: [
          h("p", { class: "dialog-text" }, "选择要排进打印视图的内容："),
          h("div", { class: "choice-list" }, [
            makeRadio("page", `当前页面「${page.title || "未命名页面"}」的全部时间轴`, true),
            makeRadio("axes", "只导出勾选的时间轴", false),
            nodeRadio
          ]),
          h(
            "div",
            { class: "check-list" },
            axisCheckboxes.length > 0 ? axisCheckboxes : h("p", { class: "dialog-text" }, "当前页面还没有时间轴")
          )
        ],
        actions: [
          { label: "取消", value: null },
          { label: "生成打印视图", value: "go", primary: true }
        ],
        dismissValue: null,
        onOpen: (box) => {
          primaryBtn = box.querySelector(".btn-primary");
          syncPrimaryDisabled();
        },
        onAction: (val) => {
          if (val === "go" && scopeState.mode === "axes" && selectedAxisIds().length === 0) {
            toast.show("至少要勾选一条时间轴", { kind: "warn" });
            return false;
          }
          return true;
        }
      });
      if (result !== "go") return null;
      if (scopeState.mode === "node" && singleNodeId) {
        return { mode: "subtree", pageId: page.id, nodeId: singleNodeId };
      }
      if (scopeState.mode === "axes") {
        const ids = selectedAxisIds();
        if (ids.length === 0) {
          toast.show("至少要勾选一条时间轴", { kind: "warn" });
          return null;
        }
        return { mode: "axes", pageId: page.id, axisIds: ids };
      }
      return { mode: "page", pageId: page.id };
    }
    function show(scope) {
      if (destroyed) return;
      currentScope2 = scope ?? { mode: "page", pageId: store.activePage().id };
      if (printRoot) {
        renderPrintOutline(printRoot, store, assets, currentScope2);
      }
      if (printPreview) {
        printPreview.hidden = false;
      }
      document.body.classList.add("is-printing");
      btnPrintGo?.focus();
    }
    function close() {
      if (printPreview) {
        printPreview.hidden = true;
      }
      document.body.classList.remove("is-printing");
    }
    async function open() {
      if (destroyed) return;
      const chosen = await askPrintScope();
      if (!chosen || destroyed) return;
      show(chosen);
    }
    async function printNow() {
      if (!isOpen() && printRoot) {
        renderPrintOutline(printRoot, store, assets, {
          mode: "page",
          pageId: store.activePage().id
        });
      }
      await waitForFontsReady2();
      window.print();
    }
    async function exportPng() {
      if (!isOpen()) {
        toast.show("请先生成打印视图，再导出图片", { kind: "warn" });
        return null;
      }
      if (exportingPng) return null;
      exportingPng = true;
      if (btnPrintPng) btnPrintPng.disabled = true;
      try {
        const effectiveScope = currentScope2 ?? {
          mode: "page",
          pageId: store.activePage().id
        };
        const result = await downloadOutlinePng({
          store,
          assets,
          scope: effectiveScope,
          getTypography,
          getFontFamilyForRole,
          scale: 2
        });
        toast.show(`已导出 ${result.fileName}（${result.width}×${result.height}）`);
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? "未知错误");
        toast.show(`导出 PNG 失败：${msg}`, { kind: "error", duration: 6e3 });
        return null;
      } finally {
        exportingPng = false;
        if (btnPrintPng) btnPrintPng.disabled = false;
      }
    }
    const onBackClick = () => {
      close();
    };
    const onPrintClick = () => {
      void printNow();
    };
    const onPngClick = () => {
      void exportPng();
    };
    const onBeforePrint = () => {
      if (isOpen()) return;
      if (printRoot) {
        renderPrintOutline(printRoot, store, assets, {
          mode: "page",
          pageId: store.activePage().id
        });
      }
    };
    btnPrintBack?.addEventListener("click", onBackClick);
    btnPrintGo?.addEventListener("click", onPrintClick);
    btnPrintPng?.addEventListener("click", onPngClick);
    window.addEventListener("beforeprint", onBeforePrint);
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      btnPrintBack?.removeEventListener("click", onBackClick);
      btnPrintGo?.removeEventListener("click", onPrintClick);
      btnPrintPng?.removeEventListener("click", onPngClick);
      window.removeEventListener("beforeprint", onBeforePrint);
    }
    return {
      get isOpen() {
        return isOpen();
      },
      get scope() {
        return currentScope2;
      },
      askPrintScope,
      open,
      show,
      close,
      printNow,
      exportPng,
      renderTo(container, targetStore, scope) {
        renderPrintOutline(container, targetStore ?? store, assets, scope);
      },
      destroy
    };
  }

  // src/ui/features/projects/project-list-modal.ts
  function createProjectListModal(opts) {
    const {
      registry,
      dialog,
      toast,
      getCurrentFolderName,
      onOpenDirectory,
      onBrowseLocal,
      onNewProject
    } = opts;
    let isOpen = false;
    async function open() {
      if (isOpen) return;
      isOpen = true;
      let entries = await registry.list();
      let keyword = "";
      const listBox = h("div", { class: "project-list-body" });
      const renderList = () => {
        clear(listBox);
        const q = keyword.trim().toLowerCase();
        const currentName = getCurrentFolderName();
        const filtered = q ? entries.filter(
          (item) => item.title.toLowerCase().includes(q) || item.folderName.toLowerCase().includes(q) || (item.diskPath ? item.diskPath.toLowerCase().includes(q) : false)
        ) : entries;
        if (filtered.length === 0) {
          listBox.appendChild(
            h(
              "div",
              { class: "project-list-empty" },
              entries.length === 0 ? "还没有登记过本地项目文件夹。点击「浏览本地项目文件夹…」打开已有项目，或「新建空白项目」并在保存时选择目录。" : "没有匹配搜索关键词的项目。"
            )
          );
          return;
        }
        const grid = h("div", { class: "project-card-grid", role: "list" });
        for (const entry of filtered) {
          const isCurrent = Boolean(currentName && currentName === entry.folderName);
          const locationLabel = entry.diskPath || entry.folderName;
          const card = h(
            "article",
            {
              class: `project-card${isCurrent ? " is-current" : ""}`,
              role: "listitem",
              "data-project-id": entry.id
            },
            [
              h("div", { class: "project-card-head" }, [
                h("div", { class: "project-card-title", title: entry.title }, entry.title || "未命名项目"),
                isCurrent ? h("span", { class: "project-card-badge" }, "当前") : null
              ]),
              h("div", { class: "project-card-path", title: locationLabel }, locationLabel),
              h(
                "div",
                { class: "project-card-meta" },
                `${entry.pageCount} 页 · ${entry.nodeCount} 节点 · 最近打开 ${formatTime(entry.lastOpenedAt || entry.updatedAt, true)}`
              ),
              h("div", { class: "project-card-actions" }, [
                h(
                  "button",
                  {
                    class: "btn btn-small btn-primary",
                    type: "button",
                    "data-action": "open-project-card",
                    onclick: () => {
                      void (async () => {
                        const handle = await registry.getHandle(entry.id);
                        if (!handle) {
                          toast.show(
                            `尚未缓存「${entry.title}」的本地文件夹授权，请点击「浏览本地项目文件夹…」重新选取一次`,
                            { kind: "warn", duration: 4800 }
                          );
                          return;
                        }
                        const ok = await onOpenDirectory(handle, entry);
                        if (ok) {
                          closeCurrent?.();
                        }
                      })();
                    }
                  },
                  isCurrent ? "重新载入" : "打开"
                ),
                h(
                  "button",
                  {
                    class: "btn btn-small",
                    type: "button",
                    "data-action": "remove-project-card",
                    title: "仅从项目列表中移除记录，不会删除本地磁盘文件",
                    onclick: () => {
                      void (async () => {
                        await registry.remove(entry.id);
                        entries = entries.filter((x) => x.id !== entry.id);
                        renderList();
                        toast.show(`已从列表中移除「${entry.title}」（本地文件已保留）`);
                      })();
                    }
                  },
                  "移除记录"
                )
              ])
            ]
          );
          grid.appendChild(card);
        }
        listBox.appendChild(grid);
      };
      const searchInput = h("input", {
        class: "input project-list-search",
        type: "search",
        placeholder: "搜索项目标题或文件夹名…",
        "aria-label": "搜索项目",
        oninput: (ev) => {
          keyword = ev.target.value;
          renderList();
        }
      });
      let closeCurrent = null;
      const toolbar = h("div", { class: "project-list-toolbar" }, [
        searchInput,
        h(
          "button",
          {
            class: "btn",
            type: "button",
            "data-action": "browse-project-folder",
            onclick: () => {
              void (async () => {
                const ok = await onBrowseLocal();
                if (ok) closeCurrent?.();
              })();
            }
          },
          "浏览本地项目文件夹…"
        ),
        h(
          "button",
          {
            class: "btn btn-primary",
            type: "button",
            "data-action": "new-project-from-list",
            onclick: () => {
              closeCurrent?.();
              void onNewProject();
            }
          },
          "新建空白项目"
        )
      ]);
      renderList();
      try {
        await dialog.open({
          title: "打开项目",
          wide: true,
          content: [toolbar, listBox],
          actions: [{ label: "关闭", value: "close" }],
          dismissValue: null,
          onOpen: (box) => {
            const closeBtn = box.querySelector(".dialog-actions .btn");
            closeCurrent = () => {
              closeBtn?.click();
            };
            searchInput.focus();
          }
        });
      } finally {
        closeCurrent = null;
        isOpen = false;
      }
    }
    return { open };
  }

  // src/platform/workspace-db.ts
  var WORKSPACE_DB_NAME = "timeline-edit-workspace";
  var WORKSPACE_DB_VERSION = 1;
  var WORKSPACE_STORE = "kv";
  var FONT_CACHE_DB_NAME = "timeline-edit-font-cache";
  var FONT_CACHE_DB_VERSION = 1;
  var FONT_CACHE_STORE = "fonts";
  var memWorkspace = /* @__PURE__ */ new Map();
  var memFonts = /* @__PURE__ */ new Map();
  var workspaceDbPromise = null;
  var fontCacheDbPromise = null;
  function hasIndexedDb3() {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  }
  function openWorkspaceDb() {
    if (workspaceDbPromise) return workspaceDbPromise;
    workspaceDbPromise = new Promise((resolve, reject) => {
      if (!hasIndexedDb3()) {
        reject(new Error("IndexedDB 不可用"));
        return;
      }
      let req;
      try {
        req = indexedDB.open(WORKSPACE_DB_NAME, WORKSPACE_DB_VERSION);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WORKSPACE_STORE)) {
          db.createObjectStore(WORKSPACE_STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          workspaceDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
          }
          workspaceDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        workspaceDbPromise = null;
        reject(req.error ?? new Error("打开工作空间缓存失败"));
      };
    });
    return workspaceDbPromise;
  }
  function openFontCacheDb() {
    if (fontCacheDbPromise) return fontCacheDbPromise;
    fontCacheDbPromise = new Promise((resolve, reject) => {
      if (!hasIndexedDb3()) {
        reject(new Error("IndexedDB 不可用"));
        return;
      }
      let req;
      try {
        req = indexedDB.open(FONT_CACHE_DB_NAME, FONT_CACHE_DB_VERSION);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FONT_CACHE_STORE)) {
          db.createObjectStore(FONT_CACHE_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          fontCacheDbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
          }
          fontCacheDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        fontCacheDbPromise = null;
        reject(req.error ?? new Error("打开字体缓存失败"));
      };
    });
    return fontCacheDbPromise;
  }
  async function kvGet(key) {
    try {
      const db = await openWorkspaceDb();
      return await new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(WORKSPACE_STORE, "readonly");
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        let result = null;
        const req = tx.objectStore(WORKSPACE_STORE).get(key);
        req.onsuccess = () => {
          const entry = req.result;
          result = entry ? entry.value : null;
        };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error ?? new Error("读取工作空间缓存失败"));
      });
    } catch {
      return memWorkspace.has(key) ? memWorkspace.get(key) : null;
    }
  }
  async function kvSet(key, value) {
    memWorkspace.set(key, value);
    try {
      const db = await openWorkspaceDb();
      return await new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(WORKSPACE_STORE, "readwrite");
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        const entry = { key, value };
        tx.objectStore(WORKSPACE_STORE).put(entry);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error ?? new Error("写入工作空间缓存失败"));
        tx.onabort = () => reject(tx.error ?? new Error("写入工作空间缓存被中断"));
      });
    } catch {
      return false;
    }
  }
  function toUint8Array2(raw) {
    if (!raw) return null;
    if (raw instanceof Uint8Array) return new Uint8Array(raw);
    if (raw instanceof ArrayBuffer) return new Uint8Array(raw.slice(0));
    return null;
  }
  function toCachedFontRecord(raw) {
    if (!raw || typeof raw.id !== "string" || !raw.id) return null;
    const bytes = toUint8Array2(raw.bytes);
    if (!bytes) return null;
    return {
      id: raw.id,
      bytes,
      hash: typeof raw.hash === "string" ? raw.hash : "",
      format: typeof raw.format === "string" ? raw.format : "",
      name: typeof raw.name === "string" ? raw.name : raw.id
    };
  }
  async function loadWorkspaceSnapshot() {
    const [rootRaw, cacheRaw] = await Promise.all([kvGet("root"), kvGet("cache")]);
    let handle = null;
    if (rootRaw && typeof rootRaw === "object") {
      const candidate = rootRaw.handle;
      if (candidate && typeof candidate === "object") {
        handle = candidate;
      }
    }
    let settingsJson = null;
    let savedAt = null;
    if (cacheRaw && typeof cacheRaw === "object") {
      const cache = cacheRaw;
      if (typeof cache.settingsJson === "string") {
        settingsJson = cache.settingsJson;
      } else if (cache.settings && typeof cache.settings === "object") {
        try {
          settingsJson = JSON.stringify(cache.settings);
        } catch {
          settingsJson = null;
        }
      }
      if (typeof cache.savedAt === "string") {
        savedAt = cache.savedAt;
      }
    }
    return { handle, settingsJson, savedAt };
  }
  async function saveWorkspaceHandle(handle) {
    return kvSet("root", { handle });
  }
  async function saveWorkspaceSettingsSnapshot(settingsJson) {
    return kvSet("cache", {
      settingsJson,
      savedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  async function getCachedFont(id) {
    if (!id) return null;
    try {
      const db = await openFontCacheDb();
      const record = await new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(FONT_CACHE_STORE, "readonly");
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        let out = null;
        const req = tx.objectStore(FONT_CACHE_STORE).get(id);
        req.onsuccess = () => {
          out = req.result ?? null;
        };
        tx.oncomplete = () => resolve(out);
        tx.onerror = () => reject(tx.error ?? new Error("读取字体缓存失败"));
      });
      const parsed = toCachedFontRecord(record);
      if (parsed) return parsed;
    } catch {
    }
    const fallback = memFonts.get(id);
    if (!fallback) return null;
    return {
      ...fallback,
      bytes: new Uint8Array(fallback.bytes)
    };
  }
  async function putCachedFont(record) {
    const safeCopy = {
      id: record.id,
      bytes: new Uint8Array(record.bytes),
      hash: record.hash,
      format: record.format,
      name: record.name
    };
    memFonts.set(record.id, safeCopy);
    try {
      const db = await openFontCacheDb();
      return await new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(FONT_CACHE_STORE, "readwrite");
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        const stored = {
          id: safeCopy.id,
          bytes: new Uint8Array(safeCopy.bytes),
          hash: safeCopy.hash,
          format: safeCopy.format,
          name: safeCopy.name
        };
        tx.objectStore(FONT_CACHE_STORE).put(stored);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error ?? new Error("写入字体缓存失败"));
        tx.onabort = () => reject(tx.error ?? new Error("写入字体缓存被中断"));
      });
    } catch {
      return false;
    }
  }
  async function deleteCachedFont(id) {
    memFonts.delete(id);
    if (!id) return true;
    try {
      const db = await openFontCacheDb();
      return await new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(FONT_CACHE_STORE, "readwrite");
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
          return;
        }
        tx.objectStore(FONT_CACHE_STORE).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error ?? new Error("删除字体缓存失败"));
      });
    } catch {
      return false;
    }
  }

  // src/ui/features/settings/workspace.ts
  var WorkspaceError = class extends Error {
    code;
    constructor(code, message) {
      super(message);
      this.name = "WorkspaceError";
      this.code = code;
    }
  };
  var DENIED_SAVE_MESSAGE = "未授权访问应用根目录，修改未保存";
  var CORRUPT_SAVE_MESSAGE = "settings.json 格式错误，已保留原文件未覆盖，修改未保存";
  function getErrorName2(err) {
    if (err && typeof err === "object" && "name" in err) {
      return String(err.name ?? "");
    }
    return "";
  }
  function getErrorMessage(err) {
    if (err instanceof Error) return err.message;
    return String(err ?? "未知错误");
  }
  function cloneSettings(settings) {
    return normalizeAppSettings(JSON.parse(JSON.stringify(settings)));
  }
  function getGlobalPicker() {
    const g = globalThis;
    return typeof g.showDirectoryPicker === "function" ? g.showDirectoryPicker : null;
  }
  async function queryPermission(handle, mode) {
    if (!handle) return "denied";
    const permHandle = handle;
    if (typeof permHandle.queryPermission !== "function") {
      return "granted";
    }
    try {
      return await permHandle.queryPermission({ mode });
    } catch {
      return "prompt";
    }
  }
  async function requestPermission(handle, mode) {
    if (!handle) return false;
    const permHandle = handle;
    if (typeof permHandle.requestPermission !== "function") {
      return true;
    }
    try {
      return await permHandle.requestPermission({ mode }) === "granted";
    } catch {
      return false;
    }
  }
  async function validateRoot(dir) {
    if (!dir || typeof dir.getFileHandle !== "function" || typeof dir.getDirectoryHandle !== "function") {
      throw new WorkspaceError("NOT_APP_ROOT", "请选择包含 index.html 的应用根目录（或 dist 目录）");
    }
    try {
      await dir.getFileHandle("index.html");
      return dir;
    } catch {
      try {
        const distSub = await dir.getDirectoryHandle("dist");
        await distSub.getFileHandle("index.html");
        return dir;
      } catch {
        throw new WorkspaceError(
          "NOT_APP_ROOT",
          "所选目录中未找到 index.html，请选择正确的应用根目录（仓库根目录或 dist/ 目录）"
        );
      }
    }
  }
  async function ensureFontsDir(dir) {
    if (!dir || typeof dir.getDirectoryHandle !== "function") return null;
    try {
      return await dir.getDirectoryHandle("fonts", { create: true });
    } catch {
      return null;
    }
  }
  function createWorkspaceManager(opts) {
    const { toast, onSettingsChange } = opts;
    let handle = null;
    let settings = defaultAppSettings();
    let status = "unbound";
    let error = "";
    let fromCache = false;
    let invalidSettingsFile = false;
    let dismissed = false;
    let lastBannerStatus = "unbound";
    let initPromise = null;
    let saveQueue = Promise.resolve();
    let mutationSeq = 0;
    const listeners = /* @__PURE__ */ new Set();
    const bannerEl = document.getElementById("workspace-banner");
    const bannerTextEl = document.getElementById("workspace-banner-text");
    const bannerActionBtn = document.getElementById("btn-workspace-action");
    const bannerDismissBtn = document.getElementById("btn-workspace-dismiss");
    function getState() {
      return {
        status,
        error,
        rootName: handle?.name ?? "",
        fromCache,
        hasHandle: handle !== null,
        invalidSettingsFile,
        settings
      };
    }
    function syncBanner() {
      if (!bannerEl) return;
      if (status === "ready") {
        bannerEl.hidden = true;
        lastBannerStatus = status;
        return;
      }
      if (status !== lastBannerStatus) {
        dismissed = false;
        lastBannerStatus = status;
      }
      if (dismissed) {
        bannerEl.hidden = true;
        return;
      }
      const namePart = handle?.name ? `「${handle.name}」` : "";
      let message = "";
      let actionLabel = "选择应用根目录";
      switch (status) {
        case "unbound":
          message = "尚未绑定应用根目录：快捷键、字体与排版设置需要保存到根目录的 settings.json。";
          actionLabel = "选择应用根目录";
          break;
        case "pending":
          message = `需要重新授权访问应用根目录${namePart}，以读取并保存最新设置。`;
          actionLabel = "重新授权";
          break;
        case "denied":
          message = `未授权访问应用根目录${namePart}，修改未保存。`;
          actionLabel = "重新授权";
          break;
        case "error":
          message = error || "无法读取应用根目录，请重新选择或重试。";
          actionLabel = handle ? "重试读取" : "选择应用根目录";
          break;
      }
      bannerEl.hidden = false;
      bannerEl.dataset.status = status;
      if (bannerTextEl) bannerTextEl.textContent = message;
      if (bannerActionBtn) bannerActionBtn.textContent = actionLabel;
    }
    function emit() {
      syncBanner();
      const snap = getState();
      for (const listener of Array.from(listeners)) {
        try {
          listener(snap);
        } catch (err) {
          console.warn("[workspace] listener error:", err);
        }
      }
    }
    function applySettings(next, source) {
      settings = normalizeAppSettings(next);
      if (onSettingsChange) {
        try {
          onSettingsChange(settings, source);
        } catch (err) {
          console.warn("[workspace] onSettingsChange error:", err);
        }
      }
      emit();
    }
    async function ensurePermission(mode, allowRequest) {
      if (!handle) return false;
      const current2 = await queryPermission(handle, mode);
      if (current2 === "granted") return true;
      if (!allowRequest) return false;
      return requestPermission(handle, mode);
    }
    async function readSettingsFromDir(dir) {
      let fh;
      try {
        fh = await dir.getFileHandle("settings.json");
      } catch (err) {
        if (getErrorName2(err) === "NotFoundError") return null;
        throw err;
      }
      const file = await fh.getFile();
      const text = await file.text();
      return parseAppSettingsJson(text);
    }
    async function writeSettingsToDir(dir, next) {
      const json = serializeAppSettings(next);
      const fh = await dir.getFileHandle("settings.json", { create: true });
      const writable = await fh.createWritable();
      await writable.write(`${json}
`);
      await writable.close();
      return json;
    }
    async function readFromRoot(readOpts = {}) {
      if (!handle) {
        throw new WorkspaceError("NO_WORKSPACE", "尚未绑定应用根目录");
      }
      const startSeq = mutationSeq;
      const dir = handle;
      const canRead = await ensurePermission("read", false);
      if (mutationSeq !== startSeq) {
        return settings;
      }
      if (!canRead) {
        status = "denied";
        error = "需要授权才能读取应用根目录";
        emit();
        throw new WorkspaceError("DENIED", error);
      }
      let parsed;
      try {
        parsed = await readSettingsFromDir(dir);
      } catch (err) {
        if (mutationSeq !== startSeq) {
          return settings;
        }
        if (err instanceof InvalidSettingsError) {
          status = "error";
          invalidSettingsFile = true;
          error = err.message;
          emit();
          throw err;
        }
        if (getErrorName2(err) === "NotAllowedError" || getErrorName2(err) === "SecurityError") {
          status = "denied";
          error = "未授权访问应用根目录";
          emit();
          throw new WorkspaceError("DENIED", error);
        }
        status = "error";
        error = `读取 settings.json 失败：${getErrorMessage(err)}`;
        emit();
        throw new WorkspaceError("IO_ERROR", error);
      }
      if (mutationSeq !== startSeq) {
        return settings;
      }
      let resolved;
      if (parsed === null) {
        resolved = normalizeAppSettings(settings);
        if (readOpts.create) {
          const writable = await ensurePermission("readwrite", true);
          if (mutationSeq !== startSeq) {
            return settings;
          }
          if (!writable) {
            status = "denied";
            error = DENIED_SAVE_MESSAGE;
            emit();
            throw new WorkspaceError("DENIED", error);
          }
          await ensureFontsDir(dir);
          if (mutationSeq !== startSeq) {
            return settings;
          }
          const json = await writeSettingsToDir(dir, resolved);
          await saveWorkspaceSettingsSnapshot(json);
        }
      } else {
        resolved = parsed;
        await saveWorkspaceSettingsSnapshot(serializeAppSettings(resolved));
      }
      if (mutationSeq !== startSeq) {
        return settings;
      }
      status = "ready";
      error = "";
      invalidSettingsFile = false;
      fromCache = false;
      applySettings(resolved, "root");
      return resolved;
    }
    async function bindRoot() {
      const picker = opts.showDirectoryPicker ?? getGlobalPicker();
      if (!picker) {
        const msg = "当前浏览器不支持目录授权，请使用 Chrome 或 Edge";
        status = "error";
        invalidSettingsFile = false;
        error = msg;
        emit();
        toast.show(msg, { kind: "error" });
        throw new WorkspaceError("UNSUPPORTED", msg);
      }
      let selected;
      try {
        selected = await picker({ id: PICKER_ID_WORKSPACE, mode: "readwrite" });
      } catch (err) {
        if (getErrorName2(err) === "AbortError") throw err;
        const msg = `无法打开目录选择器：${getErrorMessage(err)}`;
        status = "error";
        invalidSettingsFile = false;
        error = msg;
        emit();
        throw new WorkspaceError("IO_ERROR", msg);
      }
      try {
        await validateRoot(selected);
      } catch (err) {
        if (err instanceof WorkspaceError) {
          toast.show(err.message, { kind: "warn" });
        }
        throw err;
      }
      handle = selected;
      invalidSettingsFile = false;
      await saveWorkspaceHandle(selected);
      await ensureFontsDir(selected);
      try {
        const loaded = await readFromRoot({ create: true });
        toast.show("已绑定应用根目录，配置已加载");
        return loaded;
      } catch (err) {
        if (err instanceof InvalidSettingsError) {
          toast.show(err.message, { kind: "error" });
          applySettings(settings, "cache");
        } else if (err instanceof WorkspaceError && err.code === "DENIED") {
          toast.show(err.message, { kind: "warn" });
        } else {
          const msg = getErrorMessage(err);
          status = "error";
          error = msg;
          emit();
          toast.show(msg, { kind: "error" });
        }
        throw err;
      }
    }
    async function authorize() {
      if (!handle) {
        return bindRoot();
      }
      const ok = await ensurePermission("readwrite", true);
      if (!ok) {
        status = "denied";
        error = "未授权访问应用根目录";
        emit();
        toast.show(DENIED_SAVE_MESSAGE, { kind: "warn" });
        throw new WorkspaceError("DENIED", error);
      }
      try {
        return await readFromRoot({ create: true });
      } catch (err) {
        if (err instanceof InvalidSettingsError) {
          toast.show(err.message, { kind: "error" });
          applySettings(settings, "cache");
        } else if (err instanceof WorkspaceError && err.code === "DENIED") {
          toast.show(err.message, { kind: "warn" });
        }
        throw err;
      }
    }
    async function ensureWritable(writeOpts = {}) {
      const allowRequest = writeOpts.allowRequest ?? true;
      const silent = writeOpts.silent ?? false;
      if (invalidSettingsFile && status === "error") {
        if (!silent) toast.show(CORRUPT_SAVE_MESSAGE, { kind: "error" });
        return false;
      }
      if (!handle) {
        if (!silent) toast.show(DENIED_SAVE_MESSAGE, { kind: "warn" });
        return false;
      }
      const ok = await ensurePermission("readwrite", allowRequest);
      if (!ok) {
        status = "denied";
        error = DENIED_SAVE_MESSAGE;
        emit();
        if (!silent) toast.show(DENIED_SAVE_MESSAGE, { kind: "warn" });
        return false;
      }
      return true;
    }
    async function performSaveSettings(mutatorOrNext) {
      if (invalidSettingsFile && status === "error") {
        toast.show(CORRUPT_SAVE_MESSAGE, { kind: "error" });
        return false;
      }
      if (!handle) {
        toast.show(DENIED_SAVE_MESSAGE, { kind: "warn" });
        return false;
      }
      const ok = await ensurePermission("readwrite", true);
      if (!ok) {
        status = "denied";
        error = DENIED_SAVE_MESSAGE;
        emit();
        toast.show(DENIED_SAVE_MESSAGE, { kind: "warn" });
        return false;
      }
      let next;
      if (typeof mutatorOrNext === "function") {
        const draft = cloneSettings(settings);
        let result;
        try {
          result = await mutatorOrNext(draft);
        } catch (err) {
          toast.show(`保存设置失败：${getErrorMessage(err)}`, { kind: "error" });
          return false;
        }
        if (result === false) return false;
        next = normalizeAppSettings(draft);
      } else {
        next = normalizeAppSettings(mutatorOrNext);
      }
      try {
        await ensureFontsDir(handle);
        const json = await writeSettingsToDir(handle, next);
        await saveWorkspaceSettingsSnapshot(json);
        status = "ready";
        error = "";
        invalidSettingsFile = false;
        fromCache = false;
        applySettings(next, "write");
        return true;
      } catch (err) {
        const name = getErrorName2(err);
        if (name === "NotAllowedError" || name === "SecurityError") {
          status = "denied";
          error = DENIED_SAVE_MESSAGE;
          emit();
          toast.show(DENIED_SAVE_MESSAGE, { kind: "warn" });
        } else if (name === "NotFoundError") {
          status = "error";
          error = "应用目录已不可访问，请重新绑定";
          emit();
          toast.show(error, { kind: "error" });
        } else {
          const msg = `写入 settings.json 失败：${getErrorMessage(err)}`;
          status = "error";
          error = msg;
          emit();
          toast.show(msg, { kind: "error" });
        }
        return false;
      }
    }
    function saveSettings(mutatorOrNext) {
      mutationSeq++;
      const task = saveQueue.then(
        () => performSaveSettings(mutatorOrNext),
        () => performSaveSettings(mutatorOrNext)
      );
      saveQueue = task.then(
        () => void 0,
        () => void 0
      );
      return task;
    }
    async function setAutoSaveQuick(enabled) {
      if (status === "ready" && !invalidSettingsFile) {
        return saveSettings((draft) => {
          draft.preferences.autoSave = enabled;
        });
      }
      mutationSeq++;
      const next = normalizeAppSettings({
        ...settings,
        preferences: {
          ...settings.preferences,
          autoSave: enabled
        }
      });
      settings = next;
      await saveWorkspaceSettingsSnapshot(serializeAppSettings(next));
      applySettings(next, "write");
      return true;
    }
    function handleBannerAction() {
      const task = status === "pending" || status === "denied" || status === "error" && handle ? authorize() : bindRoot();
      task.catch((err) => {
        if (getErrorName2(err) === "AbortError") return;
      });
    }
    function handleBannerDismiss() {
      dismissed = true;
      syncBanner();
    }
    bannerActionBtn?.addEventListener("click", handleBannerAction);
    bannerDismissBtn?.addEventListener("click", handleBannerDismiss);
    function init() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        try {
          const snap = await loadWorkspaceSnapshot();
          let initial = defaultAppSettings();
          if (snap.settingsJson) {
            try {
              initial = parseAppSettingsJson(snap.settingsJson);
              fromCache = true;
            } catch {
              initial = defaultAppSettings();
              fromCache = false;
            }
          }
          settings = initial;
          if (snap.handle) {
            handle = snap.handle;
            status = "pending";
            emit();
            const perm = await queryPermission(handle, "read");
            if (perm === "granted") {
              try {
                return await readFromRoot({ create: false });
              } catch (err) {
                if (err instanceof InvalidSettingsError) {
                  status = "error";
                  invalidSettingsFile = true;
                  error = err.message;
                  toast.show(err.message, { kind: "error" });
                } else {
                  status = "denied";
                  error = getErrorMessage(err);
                }
                applySettings(initial, "cache");
                return initial;
              }
            }
            applySettings(initial, "cache");
            return initial;
          }
          status = "unbound";
          error = "";
          applySettings(initial, "cache");
          return initial;
        } catch (err) {
          status = "error";
          error = getErrorMessage(err);
          emit();
          return settings;
        }
      })();
      return initPromise;
    }
    return {
      init,
      bindRoot,
      authorize,
      readFromRoot,
      saveSettings,
      setAutoSaveQuick,
      ensureWritable,
      ensureFontsDir: (dir) => ensureFontsDir(dir ?? handle),
      validateRoot,
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      syncBanner,
      getSettings: () => settings,
      getHandle: () => handle,
      getState,
      get status() {
        return status;
      },
      get error() {
        return error;
      },
      get fromCache() {
        return fromCache;
      },
      get rootName() {
        return handle?.name ?? "";
      },
      get invalidSettingsFile() {
        return invalidSettingsFile;
      },
      get settings() {
        return settings;
      },
      get handle() {
        return handle;
      }
    };
  }

  // src/ui/features/settings/fonts-runtime.ts
  function fontFamilyOf(id) {
    return `TLFont_${String(id).replace(/[^a-zA-Z0-9_]/g, "_")}`;
  }
  function fontFormatOfName(name) {
    const m = /\.([a-zA-Z0-9]+)$/.exec(String(name || ""));
    return m?.[1] ? m[1].toLowerCase() : "";
  }
  function baseName2(name) {
    return String(name || "").replace(/\.[^.]+$/, "");
  }
  function sanitizeFontFileName(name) {
    let s = String(name || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim();
    if (!s) s = "font";
    const ext2 = fontFormatOfName(s);
    const stem = baseName2(s).slice(0, 80) || "font";
    return stem + (ext2 ? `.${ext2}` : "");
  }
  function uniqueFileName(desired, existingFiles) {
    const ext2 = fontFormatOfName(desired);
    const stem = ext2 ? desired.slice(0, -(ext2.length + 1)) : desired;
    const used = new Set(existingFiles.map((f) => f.toLowerCase()));
    let candidate = desired;
    let n = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${stem}-${n}${ext2 ? `.${ext2}` : ""}`;
      n += 1;
    }
    return candidate;
  }
  function formatFontBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(2)} MB`;
  }
  function toHex(buf) {
    const bytes = new Uint8Array(buf);
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) {
      const b = bytes[i] ?? 0;
      out += b.toString(16).padStart(2, "0");
    }
    return out;
  }
  async function hashFontBytes(bytes) {
    try {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
        const buf = new Uint8Array(bytes).buffer;
        const digest = await crypto.subtle.digest("SHA-256", buf);
        return toHex(digest);
      }
    } catch {
    }
    let h1 = 2166136261;
    let h2 = 16777619;
    for (let i = 0; i < bytes.length; i += 1) {
      const byte = bytes[i] ?? 0;
      h1 ^= byte;
      h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ byte, 2246822519) >>> 0;
    }
    return `fnv-${h1.toString(16)}-${h2.toString(16)}-${bytes.length}`;
  }
  function bytesToBase64(bytes) {
    let binary = "";
    const chunk = 32768;
    for (let i = 0; i < bytes.length; i += chunk) {
      const slice = bytes.subarray(i, i + chunk);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  function getErrorName3(err) {
    if (err && typeof err === "object" && "name" in err) {
      return String(err.name ?? "");
    }
    return "";
  }
  function getErrorMessage2(err) {
    if (err instanceof Error) return err.message;
    return String(err ?? "字体操作失败");
  }
  function makeId() {
    return `ft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
  function createFontsRuntime(opts) {
    const { workspace, toast, onTypographyApplied, onChange } = opts;
    const loaded = /* @__PURE__ */ new Map();
    const missing = /* @__PURE__ */ new Map();
    const listeners = /* @__PURE__ */ new Set();
    let currentSettings = workspace.getSettings();
    let lastKey = "";
    let refreshSeq = 0;
    let refreshPromise = Promise.resolve();
    let warnedSig = "";
    let inited = false;
    function emitChange() {
      if (onChange) {
        try {
          onChange();
        } catch (err) {
          console.warn("[fonts] onChange error:", err);
        }
      }
      for (const listener of Array.from(listeners)) {
        try {
          listener();
        } catch (err) {
          console.warn("[fonts] listener error:", err);
        }
      }
    }
    function unload(id) {
      const cur = loaded.get(id);
      if (!cur) return;
      try {
        document.fonts.delete(cur.face);
      } catch {
      }
      loaded.delete(id);
    }
    async function loadFontFace(id, bytes) {
      const family = fontFamilyOf(id);
      const bufferCopy = new Uint8Array(bytes).buffer;
      let face;
      try {
        face = new FontFace(family, bufferCopy);
      } catch {
        throw new Error("浏览器无法解析这个字体文件");
      }
      try {
        const readyFace = await face.load();
        document.fonts.add(readyFace);
        return readyFace;
      } catch {
        throw new Error("不是有效的字体文件，或浏览器不支持这个字体格式");
      }
    }
    function getFontFamilyForRole(role) {
      const roles = currentSettings.typography?.roles ?? defaultTypography();
      const cfg = roles[role];
      if (cfg && cfg.fontId && loaded.has(cfg.fontId)) {
        return `"${fontFamilyOf(cfg.fontId)}", ${DEFAULT_FONT_STACK}`;
      }
      return DEFAULT_FONT_STACK;
    }
    function applyTypographyCssVars(settings) {
      currentSettings = settings ?? currentSettings ?? workspace.getSettings();
      const roles = currentSettings.typography?.roles ?? defaultTypography();
      const rootStyle = document.documentElement.style;
      for (const role of TYPOGRAPHY_ROLES) {
        const cfg = roles[role] ?? DEFAULT_TYPOGRAPHY[role];
        const family = getFontFamilyForRole(role);
        const size = `${cfg.size}px`;
        const weight = String(cfg.weight);
        const line = String(cfg.lineHeight);
        rootStyle.setProperty(`--${role}-font`, family);
        rootStyle.setProperty(`--${role}-size`, size);
        rootStyle.setProperty(`--${role}-weight`, weight);
        rootStyle.setProperty(`--${role}-line`, line);
        rootStyle.setProperty(`--typo-${role}-font`, family);
        rootStyle.setProperty(`--typo-${role}-size`, size);
        rootStyle.setProperty(`--typo-${role}-weight`, weight);
        rootStyle.setProperty(`--typo-${role}-line`, line);
      }
      const pt = computePrintTypographyPt(roles);
      rootStyle.setProperty("--print-title-size", pt.title);
      rootStyle.setProperty("--print-title-weight", String(pt.titleWeight));
      rootStyle.setProperty("--print-title-line", String(pt.titleLineHeight));
      rootStyle.setProperty("--print-body-size", pt.body);
      rootStyle.setProperty("--print-body-weight", String(pt.bodyWeight));
      rootStyle.setProperty("--print-body-line", String(pt.bodyLineHeight));
      rootStyle.setProperty("--print-time-size", pt.time);
      rootStyle.setProperty("--print-time-weight", String(pt.timeWeight));
      rootStyle.setProperty("--print-time-line", String(pt.timeLineHeight));
      onTypographyApplied?.();
    }
    function cssForFamilies(families) {
      const joined = families.join(" ");
      let out = "";
      for (const [id, entry] of loaded.entries()) {
        const family = fontFamilyOf(id);
        if (!joined.includes(family)) continue;
        const fmt = isAllowedFontFormat(entry.format) ? entry.format : null;
        const cssFmt = fmt ? FONT_CSS_FORMAT_MAP[fmt] : "truetype";
        const mime = fmt ? FONT_MIME_MAP[fmt] : "application/octet-stream";
        const b64 = bytesToBase64(entry.bytes);
        out += `@font-face{font-family:"${family}";src:url(data:${mime};base64,${b64}) format("${cssFmt}");font-weight:100 900;font-style:normal;}`;
      }
      return out;
    }
    async function restoreFromCacheOne(font) {
      const existing = loaded.get(font.id);
      if (existing && existing.hash === font.hash && existing.face.status === "loaded") {
        return true;
      }
      const cached = await getCachedFont(font.id);
      if (!cached || !cached.bytes.length) return false;
      if (font.hash && cached.hash !== font.hash) return false;
      try {
        if (existing) unload(font.id);
        const face = await loadFontFace(font.id, cached.bytes);
        loaded.set(font.id, {
          face,
          bytes: cached.bytes,
          hash: font.hash || cached.hash,
          format: font.format,
          from: "cache"
        });
        missing.delete(font.id);
        return true;
      } catch {
        unload(font.id);
        return false;
      }
    }
    async function verifyFromRootOne(font) {
      const dir = workspace.getHandle();
      if (!dir || workspace.status !== "ready") return;
      try {
        const fontsDir = await dir.getDirectoryHandle("fonts", { create: false });
        const fh = await fontsDir.getFileHandle(font.file);
        const file = await fh.getFile();
        const bytes = new Uint8Array(await file.arrayBuffer());
        const actualHash = await hashFontBytes(bytes);
        if (font.hash && actualHash !== font.hash) {
          throw new Error(`字体「${font.name}」文件与清单 SHA-256 哈希不符`);
        }
        const existing = loaded.get(font.id);
        if (!existing || existing.hash !== actualHash || existing.face.status !== "loaded") {
          if (existing) unload(font.id);
          const face = await loadFontFace(font.id, bytes);
          loaded.set(font.id, {
            face,
            bytes,
            hash: font.hash || actualHash,
            format: font.format,
            from: "root"
          });
        } else if (existing.from === "cache") {
          loaded.set(font.id, { ...existing, bytes, from: "root" });
        }
        missing.delete(font.id);
        await putCachedFont({
          id: font.id,
          bytes,
          hash: font.hash || actualHash,
          format: font.format,
          name: font.name
        });
      } catch (err) {
        unload(font.id);
        missing.set(font.id, getErrorMessage2(err) || `字体「${font.name}」无法加载`);
      }
    }
    function manifestKey(settings) {
      return `${JSON.stringify(settings.fonts)}|${workspace.status}|${workspace.getHandle() ? "h" : "n"}`;
    }
    function refresh(nextSettings) {
      currentSettings = nextSettings ?? currentSettings ?? workspace.getSettings();
      const key = manifestKey(currentSettings);
      if (key === lastKey) return refreshPromise;
      lastKey = key;
      const seq = ++refreshSeq;
      const manifest = currentSettings.fonts;
      const validIds = new Set(manifest.map((f) => f.id));
      for (const id of Array.from(loaded.keys())) {
        if (!validIds.has(id)) {
          unload(id);
          missing.delete(id);
        }
      }
      for (const id of Array.from(missing.keys())) {
        if (!validIds.has(id)) {
          missing.delete(id);
        }
      }
      const isRootReady = workspace.status === "ready" && workspace.getHandle() !== null;
      refreshPromise = (async () => {
        await Promise.all(manifest.map((font) => restoreFromCacheOne(font)));
        if (seq !== refreshSeq) return;
        applyTypographyCssVars(currentSettings);
        if (isRootReady) {
          await Promise.all(manifest.map((font) => verifyFromRootOne(font)));
        } else {
          for (const font of manifest) {
            if (!loaded.has(font.id)) {
              missing.set(font.id, "字体文件未缓存，等待授权应用根目录后加载");
            }
          }
        }
        if (seq !== refreshSeq) return;
        applyTypographyCssVars(currentSettings);
        const missCount = manifest.filter((f) => missing.has(f.id)).length;
        if (missCount > 0 && isRootReady && warnedSig !== key) {
          warnedSig = key;
          toast.show(
            `有 ${missCount} 个字体缺失、损坏或校验不符，已回退默认字体；可到「设置 → 字体」查看`,
            { kind: "warn" }
          );
        }
        emitChange();
      })();
      return refreshPromise;
    }
    async function uploadFontFile(file) {
      const originalName = file?.name || "字体";
      const ext2 = fontFormatOfName(originalName);
      if (!isAllowedFontFormat(ext2)) {
        throw new Error("不支持的字体格式（仅支持 woff2 / woff / ttf / otf）");
      }
      if (!file.size) {
        throw new Error("文件为空");
      }
      if (file.size > MAX_FONT_BYTES) {
        throw new Error(`文件超过 ${formatFontBytes(MAX_FONT_BYTES)} 上限`);
      }
      const existingFonts = workspace.getSettings().fonts;
      if (existingFonts.length >= MAX_FONTS) {
        throw new Error(`字体库最多保存 ${MAX_FONTS} 个字体`);
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hash = await hashFontBytes(bytes);
      const dup = workspace.getSettings().fonts.find((f) => f.hash === hash);
      if (dup) {
        throw new Error(`与已有字体「${dup.name}」内容相同`);
      }
      const id = makeId();
      const face = await loadFontFace(id, bytes);
      const writableOk = await workspace.ensureWritable({ allowRequest: true });
      if (!writableOk) {
        try {
          document.fonts.delete(face);
        } catch {
        }
        throw new Error("未授权访问应用根目录，修改未保存");
      }
      const fontsDir = await workspace.ensureFontsDir();
      if (!fontsDir) {
        try {
          document.fonts.delete(face);
        } catch {
        }
        throw new Error("无法访问应用根目录的 fonts/ 文件夹");
      }
      const existingFiles = workspace.getSettings().fonts.map((f) => f.file);
      const fileName = uniqueFileName(sanitizeFontFileName(originalName), existingFiles);
      const entry = {
        id,
        file: fileName,
        name: baseName2(originalName).trim().slice(0, 60) || "字体",
        format: ext2,
        size: bytes.length,
        hash,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      try {
        const fh = await fontsDir.getFileHandle(fileName, { create: true });
        const writable = await fh.createWritable();
        await writable.write(new Uint8Array(bytes));
        await writable.close();
      } catch (err) {
        try {
          document.fonts.delete(face);
        } catch {
        }
        throw new Error(`写入 fonts/${fileName} 失败：${getErrorMessage2(err)}`);
      }
      const saved = await workspace.saveSettings((draft) => {
        draft.fonts.push(entry);
      });
      if (!saved) {
        try {
          await fontsDir.removeEntry(fileName);
        } catch {
        }
        try {
          document.fonts.delete(face);
        } catch {
        }
        throw new Error("未能保存字体清单到 settings.json");
      }
      loaded.set(id, { face, bytes, hash, format: ext2, from: "upload" });
      missing.delete(id);
      await putCachedFont({
        id,
        bytes,
        hash,
        format: ext2,
        name: entry.name
      });
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      emitChange();
      return entry;
    }
    async function uploadFiles(files) {
      const results = { added: [], skipped: [], errors: [] };
      const list2 = Array.from(files);
      if (list2.length === 0) return results;
      for (const file of list2) {
        const name = file?.name || "字体";
        const ext2 = fontFormatOfName(name);
        if (!isAllowedFontFormat(ext2)) {
          results.skipped.push({
            name,
            reason: "不支持的字体格式（仅支持 woff2 / woff / ttf / otf）"
          });
          continue;
        }
        if (!file.size) {
          results.errors.push({ name, reason: "文件为空" });
          continue;
        }
        if (file.size > MAX_FONT_BYTES) {
          results.skipped.push({ name, reason: `文件超过 ${formatFontBytes(MAX_FONT_BYTES)} 上限` });
          continue;
        }
        if (workspace.getSettings().fonts.length >= MAX_FONTS) {
          results.skipped.push({ name, reason: `字体库最多保存 ${MAX_FONTS} 个字体` });
          continue;
        }
        try {
          const entry = await uploadFontFile(file);
          results.added.push(entry);
        } catch (err) {
          const msg = getErrorMessage2(err);
          if (msg.includes("内容相同") || msg.includes("上限") || msg.includes("最多保存")) {
            results.skipped.push({ name, reason: msg });
          } else {
            results.errors.push({ name, reason: msg });
          }
        }
      }
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      emitChange();
      return results;
    }
    async function renameFont(id, name) {
      let trimmed = String(name || "").trim();
      if (!trimmed) {
        throw new Error("字体名称不能为空");
      }
      if (trimmed.length > 60) {
        trimmed = trimmed.slice(0, 60);
      }
      const ok = await workspace.saveSettings((draft) => {
        const entry = draft.fonts.find((f) => f.id === id);
        if (!entry) return false;
        entry.name = trimmed;
        return true;
      });
      if (!ok) return false;
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }
    async function deleteFont(id) {
      const entry = workspace.getSettings().fonts.find((f) => f.id === id);
      if (!entry) return false;
      const writableOk = await workspace.ensureWritable({ allowRequest: true });
      if (!writableOk) return false;
      const saved = await workspace.saveSettings((draft) => {
        draft.fonts = draft.fonts.filter((f) => f.id !== id);
        for (const role of TYPOGRAPHY_ROLES) {
          const cfg = draft.typography.roles[role];
          if (cfg && cfg.fontId === id) {
            cfg.fontId = "";
          }
        }
      });
      if (!saved) return false;
      const fontsDir = await workspace.ensureFontsDir();
      if (fontsDir) {
        try {
          await fontsDir.removeEntry(entry.file);
        } catch (err) {
          if (getErrorName3(err) !== "NotFoundError") {
            console.warn("[fonts] removeEntry failed:", err);
          }
        }
      }
      unload(id);
      missing.delete(id);
      await deleteCachedFont(id);
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }
    async function setRole(role, patch) {
      const ok = await workspace.saveSettings((draft) => {
        const cfg = draft.typography.roles[role];
        if (!cfg) return false;
        if (patch.fontId !== void 0) cfg.fontId = String(patch.fontId || "");
        if (patch.size !== void 0) cfg.size = Number(patch.size);
        if (patch.weight !== void 0) cfg.weight = Number(patch.weight);
        if (patch.lineHeight !== void 0) cfg.lineHeight = Number(patch.lineHeight);
        return true;
      });
      if (!ok) return false;
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }
    async function resetRole(role) {
      const def2 = DEFAULT_TYPOGRAPHY[role];
      return setRole(role, {
        fontId: def2.fontId,
        size: def2.size,
        weight: def2.weight,
        lineHeight: def2.lineHeight
      });
    }
    async function resetTypography() {
      const ok = await workspace.saveSettings((draft) => {
        draft.typography = { roles: defaultTypography() };
      });
      if (!ok) return false;
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      emitChange();
      return true;
    }
    function getStatus(id) {
      const rec = loaded.get(id);
      if (rec) return { state: "loaded", format: rec.format, from: rec.from };
      const err = missing.get(id);
      if (err) return { state: "missing", error: err };
      return { state: "loading" };
    }
    function init() {
      if (inited) return;
      inited = true;
      currentSettings = workspace.getSettings();
      applyTypographyCssVars(currentSettings);
      void refresh(currentSettings);
    }
    return {
      init,
      refresh,
      ready: () => refreshPromise,
      applyTypographyCssVars,
      getFontFamilyForRole,
      cssForFamilies,
      uploadFontFile,
      uploadFiles,
      renameFont,
      deleteFont,
      setRole,
      resetRole,
      resetTypography,
      getStatus,
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      get loadedIds() {
        return Array.from(loaded.keys());
      },
      get missingIds() {
        return Array.from(missing.keys());
      }
    };
  }

  // src/ui/features/settings/settings-modal.ts
  var ROLE_META = {
    ui: { label: TYPOGRAPHY_ROLE_LABELS.ui, hint: "顶栏、页面标签、属性面板、弹窗、菜单等界面文字" },
    title: { label: TYPOGRAPHY_ROLE_LABELS.title, hint: "节点标题、时间轴标题、打印标题" },
    body: { label: TYPOGRAPHY_ROLE_LABELS.body, hint: "节点正文；画布、打印 / PDF、PNG 同步生效" },
    time: { label: TYPOGRAPHY_ROLE_LABELS.time, hint: "节点上的时刻标签；画布、打印 / PDF、PNG 同步生效" }
  };
  var WEIGHT_OPTIONS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  function getErrorName4(err) {
    if (err && typeof err === "object" && "name" in err) {
      return String(err.name ?? "");
    }
    return "";
  }
  function getErrorMessage3(err) {
    if (err instanceof Error) return err.message;
    return String(err ?? "操作失败");
  }
  function bindingText(combo) {
    if (!combo) return "未绑定";
    return formatCombo(combo);
  }
  function createSettingsModal(opts) {
    const { workspace, fonts, dialog, toast, onShortcutsChanged } = opts;
    let boxRef = null;
    let workspaceBar = null;
    let tabsEl = null;
    let panelEl = null;
    let statusEl = null;
    let rowsEl = null;
    let fontTabEl = null;
    let fontListEl = null;
    let fontRolesEl = null;
    let fontStatusEl = null;
    let uploadBtn = null;
    let uploadInput = null;
    let generalStatusEl = null;
    let generalTabEl = null;
    let activeTab = "shortcuts";
    let capturingId = null;
    let captureHandler = null;
    let unsubWorkspace = null;
    let unsubFonts = null;
    function isReady() {
      return workspace.status === "ready";
    }
    function setShortcutStatus(text, kind = "") {
      if (!statusEl) return;
      statusEl.textContent = text;
      statusEl.className = `shortcut-status${kind ? ` is-${kind}` : ""}`;
    }
    function setFontStatus(text, kind = "") {
      if (!fontStatusEl) return;
      fontStatusEl.textContent = text;
      fontStatusEl.className = `font-status${kind ? ` is-${kind}` : ""}`;
    }
    async function ensureWorkspace() {
      if (isReady()) return true;
      try {
        if (!workspace.getHandle()) {
          await workspace.bindRoot();
        } else {
          await workspace.authorize();
        }
        return isReady();
      } catch (err) {
        if (getErrorName4(err) !== "AbortError") {
          const msg = getErrorMessage3(err);
          if (msg) toast.show(msg, { kind: "warn" });
        }
        return false;
      }
    }
    function stopCapture() {
      capturingId = null;
      if (captureHandler) {
        window.removeEventListener("keydown", captureHandler, true);
        captureHandler = null;
      }
    }
    function renderWorkspaceBar() {
      if (!workspaceBar) return;
      clear(workspaceBar);
      const st = workspace.status;
      const rootLabel = workspace.rootName ? `「${workspace.rootName}」` : "";
      let text = "";
      let btn = null;
      if (st === "ready") {
        text = `已绑定应用根目录${rootLabel} · 配置保存在根目录 settings.json`;
        workspaceBar.className = "settings-workspace is-ready";
      } else if (st === "unbound") {
        text = "尚未绑定应用根目录：配置需要保存到应用根目录的 settings.json";
        btn = {
          label: "选择应用根目录",
          onClick: () => {
            void ensureWorkspace().then(() => {
              renderWorkspaceBar();
              if (activeTab === "fonts") renderFontsAll();
            });
          }
        };
        workspaceBar.className = "settings-workspace is-warn";
      } else if (st === "pending" || st === "denied") {
        text = `工作空间待授权${rootLabel}：点击重新授权后读取与保存根目录配置`;
        btn = {
          label: "重新授权",
          onClick: () => {
            void ensureWorkspace().then(() => {
              renderWorkspaceBar();
              if (activeTab === "fonts") renderFontsAll();
            });
          }
        };
        workspaceBar.className = "settings-workspace is-warn";
      } else {
        text = `工作空间不可用：${workspace.error || "无法读取应用根目录"}`;
        btn = {
          label: workspace.getHandle() ? "重试" : "选择应用根目录",
          onClick: () => {
            void ensureWorkspace().then(() => {
              renderWorkspaceBar();
              if (activeTab === "fonts") renderFontsAll();
            });
          }
        };
        workspaceBar.className = "settings-workspace is-error";
      }
      workspaceBar.appendChild(h("span", { class: "settings-workspace-text" }, text));
      if (btn) {
        workspaceBar.appendChild(
          h(
            "button",
            {
              class: "btn btn-small btn-primary",
              type: "button",
              "data-action": "workspace-bind",
              onClick: btn.onClick
            },
            btn.label
          )
        );
      }
    }
    async function applyShortcutChanges(mutator, successText) {
      const saved = await workspace.saveSettings((draft) => {
        mutator(draft.shortcuts);
      });
      renderWorkspaceBar();
      renderShortcutRows();
      if (!saved) {
        setShortcutStatus(workspace.error || "未授权访问应用根目录，修改未保存", "error");
        return false;
      }
      setShortcutStatus(successText, "ok");
      onShortcutsChanged?.(workspace.getSettings().shortcuts);
      return true;
    }
    async function applySingleBinding(actionId, combo) {
      const label = SHORTCUT_BY_ID[actionId].label;
      return applyShortcutChanges(
        (shortcuts) => {
          setOwn(shortcuts, actionId, combo);
        },
        `已保存：${label} → ${combo ? formatCombo(combo) : "未绑定"}`
      );
    }
    function startCapture(actionId) {
      stopCapture();
      capturingId = actionId;
      setShortcutStatus(`正在录制「${SHORTCUT_BY_ID[actionId].label}」：请按下新的快捷键，Esc 取消。`);
      renderShortcutRows();
      captureHandler = (ev) => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (ev.key === "Escape") {
          stopCapture();
          renderShortcutRows();
          setShortcutStatus("已取消录制");
          return;
        }
        if (isModifierKey(ev.key)) return;
        const combo = comboFromEvent(ev);
        if (!combo) return;
        const targetId = capturingId;
        stopCapture();
        renderShortcutRows();
        if (!targetId) return;
        const currentBindings = workspace.getSettings().shortcuts;
        const result = validateShortcutBinding(targetId, combo, currentBindings);
        if (!result.ok) {
          if (result.code === "conflict" && result.conflictAction && result.combo) {
            const otherDef = SHORTCUT_BY_ID[result.conflictAction];
            const conflictCombo = result.combo;
            void dialog.confirm({
              title: "快捷键冲突",
              message: `${formatCombo(conflictCombo)} 已被「${otherDef.label}」使用。替换后「${otherDef.label}」将变为未绑定。`,
              okLabel: "替换",
              cancelLabel: "取消"
            }).then((confirmed) => {
              if (!confirmed) {
                setShortcutStatus(`未修改：与「${otherDef.label}」冲突`, "error");
                return;
              }
              void applyShortcutChanges(
                (shortcuts) => {
                  setOwn(shortcuts, otherDef.id, null);
                  setOwn(shortcuts, targetId, conflictCombo);
                },
                `已替换并保存：${SHORTCUT_BY_ID[targetId].label} → ${formatCombo(conflictCombo)}；「${otherDef.label}」已清除`
              );
            });
            return;
          }
          setShortcutStatus(result.message, "error");
          toast.show(result.message, { kind: "warn" });
          return;
        }
        const savedCombo = result.combo;
        void applySingleBinding(targetId, savedCombo).then((ok) => {
          if (ok && result.risky && savedCombo) {
            setShortcutStatus(
              `${formatCombo(savedCombo)} 已保存；但 Chrome / Edge 可能把它保留给浏览器自身，如按了没反应请改绑其它组合。`,
              "warn"
            );
          }
        });
      };
      window.addEventListener("keydown", captureHandler, true);
    }
    function renderShortcutRows() {
      if (!rowsEl) return;
      clear(rowsEl);
      const bindings = workspace.getSettings().shortcuts;
      const groups = [
        {
          id: "global",
          title: `全局命令（${SHORTCUT_ACTIONS.filter((a) => a.group === "global").length} 项）`,
          hint: "带 Ctrl 或 Alt，在输入框里也能用；Ctrl+N / Ctrl+R 可能被浏览器占用。"
        },
        {
          id: "canvas",
          title: `画布编辑命令（${SHORTCUT_ACTIONS.filter((a) => a.group === "canvas").length} 项）`,
          hint: "只在画布上或选中节点时生效，可以设成单键；在输入框里打字不会触发。"
        }
      ];
      for (const group of groups) {
        const list2 = h("ul", { class: "shortcut-list" });
        const items = SHORTCUT_ACTIONS.filter((a) => a.group === group.id);
        for (const action of items) {
          const combo = bindings[action.id];
          const isCap = capturingId === action.id;
          const risky = Boolean(combo && isRiskyShortcut(combo));
          const keyBtn = h(
            "button",
            {
              class: `shortcut-key${isCap ? " is-capturing" : ""}${!combo ? " is-unbound" : ""}`,
              type: "button",
              "data-shortcut-key": action.id,
              title: isCap ? "按下新的快捷键；Esc 取消" : "点击后按下新快捷键",
              onClick: () => {
                if (isCap) {
                  stopCapture();
                  renderShortcutRows();
                  return;
                }
                void ensureWorkspace().then((ok) => {
                  if (!ok) {
                    renderWorkspaceBar();
                    return;
                  }
                  startCapture(action.id);
                });
              }
            },
            isCap ? "请按下新快捷键…" : bindingText(combo)
          );
          const clearBtn = h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              "data-shortcut-clear": action.id,
              title: "清除这个命令的快捷键",
              onClick: () => {
                stopCapture();
                void ensureWorkspace().then((ok) => {
                  if (!ok) {
                    renderWorkspaceBar();
                    return;
                  }
                  void applySingleBinding(action.id, null);
                });
              }
            },
            "清除"
          );
          const resetBtn = h(
            "button",
            {
              class: "btn btn-small",
              type: "button",
              "data-shortcut-reset": action.id,
              title: "恢复这个命令的默认快捷键",
              onClick: () => {
                stopCapture();
                void ensureWorkspace().then((ok) => {
                  if (!ok) {
                    renderWorkspaceBar();
                    return;
                  }
                  const conflictCheck = validateShortcutBinding(
                    action.id,
                    action.defaultKey,
                    workspace.getSettings().shortcuts
                  );
                  if (!conflictCheck.ok && conflictCheck.code === "conflict" && conflictCheck.conflictAction) {
                    const other2 = SHORTCUT_BY_ID[conflictCheck.conflictAction];
                    void dialog.confirm({
                      title: "快捷键冲突",
                      message: `默认快捷键 ${formatCombo(action.defaultKey)} 已被「${other2.label}」使用。替换后「${other2.label}」将变为未绑定。`,
                      okLabel: "替换",
                      cancelLabel: "取消"
                    }).then((yes) => {
                      if (!yes) return;
                      void applyShortcutChanges(
                        (shortcuts) => {
                          setOwn(shortcuts, other2.id, null);
                          setOwn(shortcuts, action.id, action.defaultKey);
                        },
                        `已恢复默认：${action.label} → ${formatCombo(action.defaultKey)}；「${other2.label}」已清除`
                      );
                    });
                    return;
                  }
                  void applySingleBinding(action.id, action.defaultKey);
                });
              }
            },
            "默认"
          );
          list2.appendChild(
            h(
              "li",
              {
                class: `shortcut-row${isCap ? " is-capturing" : ""}`,
                "data-action": action.id
              },
              [
                h("div", { class: "shortcut-info" }, [
                  h("div", { class: "shortcut-name" }, [
                    h("span", null, action.label),
                    risky ? h(
                      "span",
                      {
                        class: "shortcut-risk",
                        title: "Chrome / Edge 可能把这个组合留给浏览器自身，导致页面收不到按键"
                      },
                      "浏览器可能占用"
                    ) : null
                  ]),
                  h("div", { class: "shortcut-desc" }, action.desc)
                ]),
                h("div", { class: "shortcut-controls" }, [keyBtn, clearBtn, resetBtn])
              ]
            )
          );
        }
        rowsEl.appendChild(
          h("section", { class: "shortcut-group", "data-group": group.id }, [
            h("div", { class: "shortcut-group-head" }, [
              h("h3", { class: "shortcut-group-title" }, group.title),
              h("span", { class: "shortcut-group-hint" }, group.hint)
            ]),
            list2
          ])
        );
      }
    }
    function buildShortcutsTab() {
      statusEl = h("div", { class: "shortcut-status", role: "status", "aria-live": "polite" });
      rowsEl = h("div", { class: "shortcut-groups" });
      const resetAllBtn = h(
        "button",
        {
          class: "btn btn-small",
          type: "button",
          "data-action": "shortcuts-reset-all",
          title: "把所有命令的快捷键恢复为默认值",
          onClick: () => {
            stopCapture();
            void ensureWorkspace().then(async (ok) => {
              if (!ok) {
                renderWorkspaceBar();
                return;
              }
              const yes = await dialog.confirm({
                title: "全部恢复默认",
                message: "确定把所有快捷键恢复为默认值吗？自定义的绑定会被覆盖。",
                okLabel: "恢复默认",
                cancelLabel: "取消"
              });
              if (!yes) return;
              await applyShortcutChanges((shortcuts) => {
                const defaults = defaultShortcutBindings();
                for (const action of SHORTCUT_ACTIONS) {
                  setOwn(
                    shortcuts,
                    action.id,
                    defaults[action.id]
                  );
                }
              }, "已全部恢复默认并保存");
            });
          }
        },
        "全部恢复默认"
      );
      const wrap2 = h("div", { class: "settings-tab-body", "data-tab": "shortcuts" }, [
        h(
          "p",
          { class: "dialog-hint settings-lead" },
          "快捷键属于应用级配置，保存在应用根目录的 settings.json，所有项目共用，不会写进项目文件。点击按键后直接按下新的组合；Esc 取消。"
        ),
        rowsEl,
        h("div", { class: "settings-foot" }, [resetAllBtn, statusEl])
      ]);
      renderShortcutRows();
      return wrap2;
    }
    function roleUsesOfFont(fontId) {
      const roles = workspace.getSettings().typography.roles;
      return TYPOGRAPHY_ROLES.filter((role) => roles[role].fontId === fontId).map(
        (role) => ROLE_META[role].label
      );
    }
    function renderFontList() {
      if (!fontListEl) return;
      clear(fontListEl);
      const fontEntries = workspace.getSettings().fonts;
      if (fontEntries.length === 0) {
        fontListEl.appendChild(
          h(
            "div",
            { class: "font-empty" },
            "还没有上传字体。点击「上传字体」添加 woff2 / woff / ttf / otf 文件，字体文件会保存到应用根目录 fonts/，所有项目共用。"
          )
        );
        return;
      }
      const ul = h("ul", { class: "font-list" });
      const ready = isReady();
      for (const entry of fontEntries) {
        const st = fonts.getStatus(entry.id);
        const stateText = st.state === "loaded" ? "已加载" : st.state === "missing" ? `无法加载：${st.error}` : "加载中…";
        const stateClass = st.state === "loaded" ? "is-ok" : st.state === "missing" ? "is-error" : "";
        const used = roleUsesOfFont(entry.id);
        const previewFamily = st.state === "loaded" ? `"${fontFamilyOf(entry.id)}", var(--font)` : "var(--font)";
        const nameInput = h("input", {
          class: "input font-name-input",
          type: "text",
          value: entry.name,
          maxlength: "60",
          disabled: !ready,
          "data-font-rename": entry.id,
          "aria-label": "字体显示名称",
          title: "修改显示名称后按回车或点别处保存",
          onChange: (ev) => {
            const input = ev.currentTarget;
            const next = input.value.trim();
            if (!next) {
              input.value = entry.name;
              setFontStatus("字体名称不能为空", "error");
              return;
            }
            if (next === entry.name) return;
            void fonts.renameFont(entry.id, next).then((ok) => {
              if (!ok) {
                input.value = entry.name;
                setFontStatus("未授权访问应用根目录，修改未保存", "error");
                return;
              }
              setFontStatus(`已重命名字体为「${next}」并保存`, "ok");
              renderFontsAll();
            }).catch((err) => {
              input.value = entry.name;
              const msg = getErrorMessage3(err);
              setFontStatus(msg, "error");
              toast.show(msg, { kind: "warn" });
            });
          },
          onKeyDown: (ev) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              ev.currentTarget.blur();
            }
            ev.stopPropagation();
          }
        });
        const delBtn = h(
          "button",
          {
            class: "btn btn-small btn-danger",
            type: "button",
            disabled: !ready,
            "data-font-delete": entry.id,
            title: "从应用根目录 fonts/ 删除这个字体文件",
            onClick: () => {
              void dialog.confirm({
                title: "删除字体",
                message: `删除字体「${entry.name}」？
字体文件会从应用根目录 fonts/ 移除；正在使用它的排版角色会回退到默认系统字体（保留字号、字重与行高）。`,
                okLabel: "删除",
                cancelLabel: "取消",
                danger: true
              }).then(async (ok) => {
                if (!ok) return;
                const deleted = await fonts.deleteFont(entry.id);
                if (!deleted) {
                  setFontStatus("未授权访问应用根目录，修改未保存", "error");
                  return;
                }
                setFontStatus(`已删除字体「${entry.name}」`, "ok");
                renderFontsAll();
              });
            }
          },
          "删除"
        );
        ul.appendChild(
          h("li", { class: "font-item", "data-font-id": entry.id }, [
            h("div", { class: "font-item-main" }, [
              h("div", { class: "font-preview-line", style: { fontFamily: previewFamily } }, "时间轴 Aa 123"),
              h("div", { class: "font-name-row" }, [
                nameInput,
                h(
                  "span",
                  {
                    class: `font-state${stateClass ? ` ${stateClass}` : ""}`,
                    "data-font-state": entry.id
                  },
                  stateText
                )
              ]),
              h("div", { class: "font-meta" }, [
                `${entry.file} · ${entry.format.toUpperCase()} · ${formatFontBytes(entry.size)}`,
                used.length > 0 ? h("span", { class: "font-used" }, `使用中：${used.join(" / ")}`) : null
              ])
            ]),
            h("div", { class: "font-item-actions" }, [delBtn])
          ])
        );
      }
      fontListEl.appendChild(ul);
    }
    function isEditingFontControl() {
      const active = document.activeElement;
      return Boolean(
        active && fontTabEl?.contains(active) && /INPUT|SELECT|TEXTAREA/.test(active.tagName)
      );
    }
    function refreshFontsAfterRoleChange() {
      renderFontList();
      if (!isEditingFontControl()) {
        renderFontRoles();
      }
    }
    function renderFontRoles() {
      if (!fontRolesEl) return;
      clear(fontRolesEl);
      const currentSettings = workspace.getSettings();
      const roles = currentSettings.typography.roles;
      const fontEntries = currentSettings.fonts;
      const ready = isReady();
      for (const role of TYPOGRAPHY_ROLES) {
        const cfg = roles[role] ?? DEFAULT_TYPOGRAPHY[role];
        const meta = ROLE_META[role];
        const fontSelect = h(
          "select",
          {
            class: "select typo-input",
            disabled: !ready,
            "data-role-font": role,
            onChange: (ev) => {
              const select = ev.currentTarget;
              void fonts.setRole(role, { fontId: select.value }).then((ok) => {
                if (!ok) {
                  setFontStatus("未授权访问应用根目录，修改未保存", "error");
                  refreshFontsAfterRoleChange();
                  return;
                }
                setFontStatus(`已保存排版设置：${meta.label}字体`, "ok");
                refreshFontsAfterRoleChange();
              });
            }
          },
          [
            h("option", { value: "" }, "默认系统字体"),
            ...fontEntries.map((f) => {
              const st = fonts.getStatus(f.id);
              const suffix = st.state === "missing" ? "（无法加载）" : "";
              return h("option", { value: f.id }, f.name + suffix);
            })
          ]
        );
        fontSelect.value = cfg.fontId || "";
        if (fontSelect.value !== (cfg.fontId || "")) {
          fontSelect.value = "";
        }
        const sizeInput = h("input", {
          class: "input typo-input",
          type: "number",
          min: 8,
          max: 72,
          step: 0.5,
          value: String(cfg.size),
          disabled: !ready,
          "data-role-size": role,
          onChange: (ev) => {
            const input = ev.currentTarget;
            const v = Number(input.value);
            const currentSize = workspace.getSettings().typography.roles[role]?.size ?? cfg.size;
            if (!Number.isFinite(v) || v < 8 || v > 72) {
              input.value = String(currentSize);
              setFontStatus("字号需在 8–72 px 之间", "error");
              return;
            }
            void fonts.setRole(role, { size: v }).then((ok) => {
              if (!ok) {
                setFontStatus("未授权访问应用根目录，修改未保存", "error");
                refreshFontsAfterRoleChange();
                return;
              }
              setFontStatus(`已保存排版设置：${meta.label}字号`, "ok");
              refreshFontsAfterRoleChange();
            });
          },
          onKeyDown: (ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") ev.currentTarget.blur();
          }
        });
        const weightChoices = WEIGHT_OPTIONS.includes(cfg.weight) ? WEIGHT_OPTIONS : [...WEIGHT_OPTIONS, cfg.weight].sort((a, b) => a - b);
        const weightSelect = h(
          "select",
          {
            class: "select typo-input",
            disabled: !ready,
            "data-role-weight": role,
            onChange: (ev) => {
              const select = ev.currentTarget;
              void fonts.setRole(role, { weight: Number(select.value) }).then((ok) => {
                if (!ok) {
                  setFontStatus("未授权访问应用根目录，修改未保存", "error");
                  refreshFontsAfterRoleChange();
                  return;
                }
                setFontStatus(`已保存排版设置：${meta.label}字重`, "ok");
                refreshFontsAfterRoleChange();
              });
            }
          },
          weightChoices.map((w) => h("option", { value: String(w) }, String(w)))
        );
        weightSelect.value = String(cfg.weight);
        const lineInput = h("input", {
          class: "input typo-input",
          type: "number",
          min: 1,
          max: 3,
          step: 0.05,
          value: String(cfg.lineHeight),
          disabled: !ready,
          "data-role-line": role,
          onChange: (ev) => {
            const input = ev.currentTarget;
            const v = Number(input.value);
            const currentLine = workspace.getSettings().typography.roles[role]?.lineHeight ?? cfg.lineHeight;
            if (!Number.isFinite(v) || v < 1 || v > 3) {
              input.value = String(currentLine);
              setFontStatus("行高需在 1–3 之间", "error");
              return;
            }
            void fonts.setRole(role, { lineHeight: v }).then((ok) => {
              if (!ok) {
                setFontStatus("未授权访问应用根目录，修改未保存", "error");
                refreshFontsAfterRoleChange();
                return;
              }
              setFontStatus(`已保存排版设置：${meta.label}行高`, "ok");
              refreshFontsAfterRoleChange();
            });
          },
          onKeyDown: (ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") ev.currentTarget.blur();
          }
        });
        const resetRoleBtn = h(
          "button",
          {
            class: "btn btn-small",
            type: "button",
            disabled: !ready,
            "data-role-reset": role,
            title: `将「${meta.label}」排版恢复为默认值`,
            onClick: () => {
              void fonts.resetRole(role).then((ok) => {
                if (!ok) {
                  setFontStatus("未授权访问应用根目录，修改未保存", "error");
                  return;
                }
                setFontStatus(`已恢复「${meta.label}」默认排版`, "ok");
                renderFontsAll();
              });
            }
          },
          "恢复默认"
        );
        fontRolesEl.appendChild(
          h("div", { class: "typo-role", "data-role": role }, [
            h("div", { class: "typo-role-head" }, [
              h("strong", { class: "typo-role-name" }, meta.label),
              h("span", { class: "typo-role-hint" }, meta.hint),
              resetRoleBtn
            ]),
            h("div", { class: "typo-grid" }, [
              h("label", { class: "typo-field is-wide" }, [h("span", null, "字体"), fontSelect]),
              h("label", { class: "typo-field" }, [h("span", null, "字号 px"), sizeInput]),
              h("label", { class: "typo-field" }, [h("span", null, "字重"), weightSelect]),
              h("label", { class: "typo-field" }, [h("span", null, "行高"), lineInput])
            ])
          ])
        );
      }
    }
    function renderFontsAll() {
      if (!fontTabEl) return;
      const ready = isReady();
      if (uploadBtn) uploadBtn.disabled = !ready;
      if (uploadInput) uploadInput.disabled = !ready;
      renderFontList();
      renderFontRoles();
      const sample = fontTabEl.querySelector(".typo-sample");
      if (sample) sample.classList.toggle("is-disabled", !ready);
    }
    async function handleFontFiles(files) {
      if (files.length === 0) return;
      if (!isReady()) {
        const ok = await ensureWorkspace();
        renderWorkspaceBar();
        if (!ok) {
          setFontStatus("未授权访问应用根目录，修改未保存", "error");
          return;
        }
      }
      setFontStatus("正在上传并校验字体…");
      const res = await fonts.uploadFiles(files);
      const parts = [];
      if (res.added.length > 0) {
        parts.push(`已上传 ${res.added.length} 个字体：${res.added.map((f) => f.name).join("、")}`);
      }
      if (res.skipped.length > 0) {
        parts.push(
          `跳过 ${res.skipped.length} 个（${res.skipped.map((x) => `${x.name}：${x.reason}`).join("；")}）`
        );
      }
      if (res.errors.length > 0) {
        parts.push(
          `失败 ${res.errors.length} 个（${res.errors.map((x) => `${x.name}：${x.reason}`).join("；")}）`
        );
      }
      const kind = res.errors.length > 0 ? "error" : res.skipped.length > 0 ? "warn" : "ok";
      setFontStatus(parts.join("；") || "没有可上传的字体", kind);
      if (res.added.length > 0) {
        toast.show(`已上传 ${res.added.length} 个字体并保存到 fonts/`, {
          kind: res.skipped.length > 0 || res.errors.length > 0 ? "warn" : "info"
        });
      }
      renderFontsAll();
    }
    function buildFontsTab() {
      uploadInput = h("input", {
        type: "file",
        class: "font-upload-input",
        multiple: true,
        accept: ".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf",
        "aria-label": "选择字体文件",
        onChange: (ev) => {
          const input = ev.currentTarget;
          const files = Array.from(input.files ?? []);
          input.value = "";
          void handleFontFiles(files);
        }
      });
      uploadInput.style.display = "none";
      uploadBtn = h(
        "button",
        {
          class: "btn btn-primary",
          type: "button",
          disabled: !isReady(),
          "data-action": "font-upload",
          title: "上传 woff2 / woff / ttf / otf 字体文件到应用根目录 fonts/",
          onClick: () => {
            if (isReady()) {
              uploadInput?.click();
            } else {
              void ensureWorkspace().then((ok) => {
                renderWorkspaceBar();
                renderFontsAll();
                if (ok) uploadInput?.click();
              });
            }
          }
        },
        "上传字体"
      );
      fontStatusEl = h("div", { class: "font-status", role: "status", "aria-live": "polite" });
      fontListEl = h("div", { class: "font-list-box" });
      fontRolesEl = h("div", { class: "typo-roles" });
      const resetTypoBtn = h(
        "button",
        {
          class: "btn btn-small",
          type: "button",
          disabled: !isReady(),
          "data-action": "typography-reset",
          onClick: () => {
            void dialog.confirm({
              title: "恢复默认排版",
              message: "确定把界面、标题、正文、时刻四个角色的字体、字号、字重、行高全部恢复默认吗？",
              okLabel: "恢复默认",
              cancelLabel: "取消"
            }).then(async (ok) => {
              if (!ok) return;
              const saved = await fonts.resetTypography();
              if (!saved) {
                setFontStatus("未授权访问应用根目录，修改未保存", "error");
                return;
              }
              setFontStatus("已恢复默认排版并保存", "ok");
              renderFontsAll();
            });
          }
        },
        "恢复默认排版"
      );
      fontTabEl = h("div", { class: "settings-tab-body font-tab", "data-tab": "fonts" }, [
        h(
          "p",
          { class: "dialog-hint settings-lead" },
          "字体库属于整个应用：字体文件保存在应用根目录 fonts/，清单与排版设置写入 settings.json，不进入任何项目文件夹；换机或分享项目时缺字体则回退默认系统字体。"
        ),
        h("section", { class: "font-section" }, [
          h("div", { class: "font-section-head" }, [
            h("h3", { class: "font-section-title" }, "全局字体库"),
            h("div", { class: "font-section-actions" }, [uploadBtn, uploadInput])
          ]),
          fontListEl
        ]),
        fontStatusEl,
        h("section", { class: "font-section" }, [
          h("div", { class: "font-section-head" }, [
            h("h3", { class: "font-section-title" }, "排版设置"),
            resetTypoBtn
          ]),
          h("div", { class: "typo-sample" }, [
            h("div", { class: "typo-sample-title" }, "标题示例：产品发布里程碑"),
            h(
              "div",
              { class: "typo-sample-body" },
              "正文示例：按顺序梳理关键事件、人物与素材，保存为本地项目并输出打印视图。"
            ),
            h("div", { class: "typo-sample-time" }, "2026-12-19 09:30 · 时刻示例")
          ]),
          fontRolesEl
        ])
      ]);
      renderFontsAll();
      return fontTabEl;
    }
    function setGeneralStatus(text, kind = "") {
      if (!generalStatusEl) return;
      generalStatusEl.textContent = text;
      generalStatusEl.className = `general-status${kind ? ` is-${kind}` : ""}`;
    }
    function connectorHintForView(view) {
      if (view === "horizontal") {
        return "横向视图使用圆角折线或直角折线（若默认选了其他样式，新建横向项目时将自动使用圆角折线）。";
      }
      if (view === "fishbone") {
        return "鱼骨图使用固定的鱼骨斜折线样式。";
      }
      return "纵向视图支持全部 4 种连接线样式。";
    }
    function renderThemeSwatches(container, themeId) {
      clear(container);
      const theme = getNodeTheme(themeId);
      for (const color of theme.colors.slice(0, 6)) {
        container.appendChild(h("span", { class: "theme-dot", style: { background: color } }));
      }
    }
    async function savePreferenceChange(mutator, successText) {
      const ok = await ensureWorkspace();
      if (!ok) {
        renderWorkspaceBar();
        setGeneralStatus("未授权访问应用根目录，修改未保存", "error");
        return false;
      }
      const saved = await workspace.saveSettings((draft) => {
        mutator(draft.preferences);
      });
      renderWorkspaceBar();
      if (!saved) {
        setGeneralStatus(workspace.error || "未授权访问应用根目录，修改未保存", "error");
        return false;
      }
      setGeneralStatus(successText, "ok");
      return true;
    }
    function buildGeneralTab() {
      const prefs = workspace.getSettings().preferences;
      generalStatusEl = h("div", { class: "general-status", role: "status", "aria-live": "polite" });
      const autoSaveCheck = h("input", {
        type: "checkbox",
        "data-setting": "auto-save",
        checked: prefs.autoSave !== false,
        onChange: (ev) => {
          const input = ev.currentTarget;
          const checked = input.checked;
          void savePreferenceChange(
            (p) => {
              p.autoSave = checked;
            },
            checked ? "已开启自动保存并写入 settings.json" : "已关闭自动保存并写入 settings.json"
          ).then((ok) => {
            if (!ok) input.checked = workspace.getSettings().preferences.autoSave !== false;
          });
        }
      });
      const viewSelect = h(
        "select",
        {
          class: "select general-select",
          "data-setting": "default-view"
        },
        VIEW_ORIENTATIONS.map((v) => h("option", { value: v.id }, v.label))
      );
      viewSelect.value = prefs.defaultView;
      const connectorHintEl = h(
        "div",
        { class: "general-hint" },
        connectorHintForView(prefs.defaultView)
      );
      viewSelect.addEventListener("change", () => {
        const nextView = viewSelect.value;
        connectorHintEl.textContent = connectorHintForView(nextView);
        void savePreferenceChange(
          (p) => {
            p.defaultView = nextView;
          },
          "已保存默认排列方向"
        ).then((ok) => {
          if (!ok) {
            const cur = workspace.getSettings().preferences.defaultView;
            viewSelect.value = cur;
            connectorHintEl.textContent = connectorHintForView(cur);
          }
        });
      });
      const connectorSelect = h(
        "select",
        {
          class: "select general-select",
          "data-setting": "default-connector"
        },
        CONNECTOR_STYLES.map((c) => h("option", { value: c.id }, c.label))
      );
      connectorSelect.value = prefs.defaultConnector;
      connectorSelect.addEventListener("change", () => {
        const nextConn = connectorSelect.value;
        void savePreferenceChange(
          (p) => {
            p.defaultConnector = nextConn;
          },
          "已保存默认连接线样式"
        ).then((ok) => {
          if (!ok) {
            connectorSelect.value = workspace.getSettings().preferences.defaultConnector;
          }
        });
      });
      const themeSwatches = h("span", { class: "theme-dots general-theme-dots", "aria-hidden": "true" });
      renderThemeSwatches(themeSwatches, prefs.defaultTheme);
      const themeSelect = h(
        "select",
        {
          class: "select general-select",
          "data-setting": "default-theme"
        },
        NODE_THEMES.map((t) => h("option", { value: t.id }, t.label))
      );
      themeSelect.value = prefs.defaultTheme;
      themeSelect.addEventListener("change", () => {
        const nextTheme = themeSelect.value;
        renderThemeSwatches(themeSwatches, nextTheme);
        void savePreferenceChange(
          (p) => {
            p.defaultTheme = nextTheme;
          },
          "已保存默认颜色主题"
        ).then((ok) => {
          if (!ok) {
            const cur = workspace.getSettings().preferences.defaultTheme;
            themeSelect.value = cur;
            renderThemeSwatches(themeSwatches, cur);
          }
        });
      });
      const assetPolicySelect = h(
        "select",
        {
          class: "select general-select",
          "data-setting": "asset-storage-policy"
        },
        [
          h("option", { value: "threshold" }, "按大小阈值自动分流（推荐）"),
          h("option", { value: "ask" }, "每次导入时询问"),
          h("option", { value: "copy" }, "始终复制到项目 assets/"),
          h("option", { value: "link" }, "始终仅引用外部原文件")
        ]
      );
      assetPolicySelect.value = prefs.assetStoragePolicy;
      const thresholdInput = h("input", {
        class: "input general-threshold-input",
        type: "number",
        min: 1,
        max: 2048,
        step: 1,
        value: String(prefs.assetThresholdMb),
        disabled: prefs.assetStoragePolicy !== "threshold",
        "data-setting": "asset-threshold-mb",
        "aria-label": "素材复制与引用分流阈值（MB）"
      });
      const assetHintEl = h(
        "p",
        { class: "general-hint" },
        "按阈值分流时：小于阈值的文件自动复制到项目 assets/（防丢图），大于等于阈值的大文件自动仅引用原文件（省磁盘空间、秒导入）。"
      );
      assetPolicySelect.addEventListener("change", () => {
        const nextPolicy = assetPolicySelect.value;
        thresholdInput.disabled = nextPolicy !== "threshold";
        void savePreferenceChange(
          (p) => {
            p.assetStoragePolicy = nextPolicy;
          },
          "已保存媒体素材存储方式"
        ).then((ok) => {
          if (!ok) {
            const cur = workspace.getSettings().preferences.assetStoragePolicy;
            assetPolicySelect.value = cur;
            thresholdInput.disabled = cur !== "threshold";
          }
        });
      });
      thresholdInput.addEventListener("change", () => {
        const raw = Math.round(Number(thresholdInput.value));
        const clamped = Number.isFinite(raw) ? Math.max(1, Math.min(2048, raw)) : 50;
        thresholdInput.value = String(clamped);
        void savePreferenceChange(
          (p) => {
            p.assetThresholdMb = clamped;
          },
          `已保存分流阈值：${clamped} MB`
        ).then((ok) => {
          if (!ok) {
            thresholdInput.value = String(workspace.getSettings().preferences.assetThresholdMb);
          }
        });
      });
      generalTabEl = h("div", { class: "settings-tab-body general-tab", "data-tab": "general" }, [
        h(
          "p",
          { class: "dialog-hint settings-lead" },
          "这些偏好保存在应用根目录的 settings.json，对所有新建项目与当前会话生效。"
        ),
        h("section", { class: "general-section" }, [
          h("h3", { class: "general-section-title" }, "自动保存"),
          h("label", { class: "check general-check" }, [
            autoSaveCheck,
            h("span", null, "启用自动保存")
          ]),
          h(
            "p",
            { class: "general-hint" },
            "已打开本地项目文件夹且已授权写入时，改动会在停顿约 1.5 秒后自动写回 timeline.json；尚未保存为项目文件夹时，修改会自动存入「草稿列表」。"
          )
        ]),
        h("section", { class: "general-section" }, [
          h("h3", { class: "general-section-title" }, "媒体素材存储策略"),
          h("div", { class: "general-grid" }, [
            h("label", { class: "general-field" }, [
              h("span", { class: "general-field-label" }, "默认存储方式"),
              assetPolicySelect
            ]),
            h("label", { class: "general-field" }, [
              h("span", { class: "general-field-label" }, "分流阈值（MB）"),
              thresholdInput
            ])
          ]),
          assetHintEl
        ]),
        h("section", { class: "general-section" }, [
          h("h3", { class: "general-section-title" }, "新建项目默认视图"),
          h("div", { class: "general-grid" }, [
            h("label", { class: "general-field" }, [
              h("span", { class: "general-field-label" }, "默认排列方向"),
              viewSelect
            ]),
            h("label", { class: "general-field" }, [
              h("span", { class: "general-field-label" }, "默认连接线"),
              connectorSelect,
              connectorHintEl
            ]),
            h("label", { class: "general-field" }, [
              h("span", { class: "general-field-label" }, "默认颜色主题"),
              h("div", { class: "general-theme-row" }, [themeSelect, themeSwatches])
            ])
          ])
        ]),
        generalStatusEl
      ]);
      return generalTabEl;
    }
    function renderPanel() {
      if (!panelEl) return;
      stopCapture();
      clear(panelEl);
      statusEl = null;
      rowsEl = null;
      fontTabEl = null;
      fontListEl = null;
      fontRolesEl = null;
      fontStatusEl = null;
      uploadBtn = null;
      uploadInput = null;
      generalStatusEl = null;
      generalTabEl = null;
      if (activeTab === "fonts") {
        panelEl.appendChild(buildFontsTab());
      } else if (activeTab === "general") {
        panelEl.appendChild(buildGeneralTab());
      } else {
        panelEl.appendChild(buildShortcutsTab());
      }
      if (tabsEl) {
        tabsEl.querySelectorAll(".settings-tab-btn").forEach((btn) => {
          const on = btn.dataset.tab === activeTab;
          btn.classList.toggle("is-active", on);
          btn.setAttribute("aria-selected", String(on));
        });
      }
      if (boxRef) {
        const titleEl = boxRef.querySelector(".dialog-title");
        if (titleEl) {
          titleEl.textContent = activeTab === "fonts" ? "设置 · 字体" : activeTab === "general" ? "设置 · 常规与默认视图" : "设置 · 快捷键";
        }
      }
      renderWorkspaceBar();
    }
    function switchTab(tab) {
      activeTab = tab === "fonts" ? "fonts" : tab === "general" ? "general" : "shortcuts";
      renderPanel();
    }
    function cleanup() {
      stopCapture();
      boxRef = null;
      workspaceBar = null;
      tabsEl = null;
      panelEl = null;
      statusEl = null;
      rowsEl = null;
      fontTabEl = null;
      fontListEl = null;
      fontRolesEl = null;
      fontStatusEl = null;
      uploadBtn = null;
      uploadInput = null;
      generalStatusEl = null;
      generalTabEl = null;
      unsubWorkspace?.();
      unsubWorkspace = null;
      unsubFonts?.();
      unsubFonts = null;
    }
    function open(openOpts = {}) {
      if (boxRef) {
        if (openOpts.tab) switchTab(openOpts.tab);
        return Promise.resolve();
      }
      capturingId = null;
      activeTab = openOpts.tab === "fonts" ? "fonts" : openOpts.tab === "general" ? "general" : "shortcuts";
      workspaceBar = h("div", { class: "settings-workspace" });
      tabsEl = h("div", { class: "settings-tabs", role: "tablist", "aria-label": "设置分类" }, [
        h(
          "button",
          {
            class: "settings-tab-btn",
            type: "button",
            role: "tab",
            "data-tab": "shortcuts",
            onClick: () => switchTab("shortcuts")
          },
          "快捷键"
        ),
        h(
          "button",
          {
            class: "settings-tab-btn",
            type: "button",
            role: "tab",
            "data-tab": "general",
            onClick: () => switchTab("general")
          },
          "常规与默认视图"
        ),
        h(
          "button",
          {
            class: "settings-tab-btn",
            type: "button",
            role: "tab",
            "data-tab": "fonts",
            onClick: () => switchTab("fonts")
          },
          "字体"
        )
      ]);
      panelEl = h("div", { class: "settings-panel" });
      const content = h("div", { class: "settings-wrap" }, [workspaceBar, tabsEl, panelEl]);
      unsubWorkspace = workspace.subscribe(() => {
        if (!boxRef) return;
        renderWorkspaceBar();
        if (activeTab === "shortcuts") {
          renderShortcutRows();
        } else if (activeTab === "fonts") {
          const active = document.activeElement;
          if (!active || !fontTabEl?.contains(active) || !/INPUT|SELECT|TEXTAREA/.test(active.tagName)) {
            renderFontsAll();
          }
        }
      });
      unsubFonts = fonts.subscribe(() => {
        if (!boxRef || activeTab !== "fonts" || !fontTabEl) return;
        const active = document.activeElement;
        if (active && fontTabEl.contains(active) && /INPUT|SELECT|TEXTAREA/.test(active.tagName)) {
          return;
        }
        renderFontsAll();
      });
      return dialog.open({
        title: activeTab === "fonts" ? "设置 · 字体" : activeTab === "general" ? "设置 · 常规与默认视图" : "设置 · 快捷键",
        className: "dialog-settings",
        wide: true,
        content,
        actions: [{ label: "关闭", value: null, primary: true }],
        dismissValue: null,
        onOpen: (box) => {
          boxRef = box;
          renderPanel();
        }
      }).then(() => {
        cleanup();
      });
    }
    return {
      open,
      switchTab,
      get isOpen() {
        return boxRef !== null;
      }
    };
  }

  // src/ui/features/settings/help-modal.ts
  var LOCAL_SEEN_KEY = "timeline-edit.help.localSeen";
  function getLocalSeen() {
    try {
      return window.localStorage.getItem(LOCAL_SEEN_KEY) === "1";
    } catch {
      return false;
    }
  }
  function setLocalSeen() {
    try {
      window.localStorage.setItem(LOCAL_SEEN_KEY, "1");
    } catch {
    }
  }
  function clearLocalSeen() {
    try {
      window.localStorage.removeItem(LOCAL_SEEN_KEY);
    } catch {
    }
  }
  function badge(n) {
    return h("span", { class: "help-num" }, String(n));
  }
  function stepCard(n, title, text) {
    return h("li", { class: "help-step" }, [
      h("span", { class: "help-step-num" }, String(n)),
      h("div", null, [
        h("div", { class: "help-step-title" }, title),
        h("div", { class: "help-step-text" }, text)
      ])
    ]);
  }
  function infoCard(title, text) {
    return h("div", { class: "help-card" }, [
      h("div", { class: "help-card-title" }, title),
      h("div", { class: "help-card-text" }, text)
    ]);
  }
  function buildConnectorSvg() {
    return svgEl(
      "svg",
      {
        viewBox: "0 0 110 110",
        width: "92",
        height: "92",
        "aria-hidden": "true",
        style: "position:absolute;left:18px;top:14px;pointer-events:none;overflow:visible;"
      },
      [
        // 根节点到两个子节点的平滑贝塞尔分支示意线
        svgEl("path", {
          d: "M 28 24 C 54 24, 54 58, 72 58",
          fill: "none",
          stroke: "#9bb4d8",
          "stroke-width": "2",
          "stroke-linecap": "round"
        }),
        svgEl("path", {
          d: "M 28 24 C 54 24, 54 96, 72 96",
          fill: "none",
          stroke: "#9bb4d8",
          "stroke-width": "2",
          "stroke-linecap": "round"
        })
      ]
    );
  }
  function createHelpModal(opts) {
    const { workspace, dialog, getBindings, onOpenSettings } = opts;
    let overlay = null;
    let lastFocus = null;
    let closeResolve = null;
    let activeTab = "layout";
    let shortcutBox = null;
    let autoShown = false;
    function currentBindings() {
      return getBindings ? getBindings() : workspace.getSettings().shortcuts;
    }
    function kbdOf(id) {
      const combo = currentBindings()[id];
      return combo ? formatCombo(combo) : "未绑定";
    }
    function buildLayoutTab() {
      const map = h(
        "div",
        {
          class: "help-map",
          role: "img",
          "aria-label": "时间轴编辑工具界面布局示意图"
        },
        [
          h("div", { class: "help-map-topbar" }, [
            h("div", { class: "help-map-brand" }, [badge(1), h("span", null, "未命名项目")]),
            h(
              "div",
              { class: "help-map-topbtns" },
              "文件（新建 / 打开 / 另存为 / 草稿 / Markdown / 打印视图）· 保存 · 撤销 / 重做 · 视图（方向 / 连接线 / 主题）· 缩放 · 收藏 · 搜索 · 设置 · 帮助"
            )
          ]),
          h("div", { class: "help-map-tabs" }, [badge(2), "页面标签：页面一　页面二　＋"]),
          h("div", { class: "help-map-main" }, [
            h("div", { class: "help-map-canvas" }, [
              h("div", { class: "help-map-canvas-title" }, [badge(3), "画布（时间轴树形分支）"]),
              h("div", { class: "help-map-axis" }, [
                h("div", { class: "help-map-axis-line" }),
                buildConnectorSvg(),
                h("div", { class: "help-map-node" }, [
                  h("span", { class: "help-map-ring" }),
                  "节点卡片"
                ]),
                h("div", { class: "help-map-node is-child" }, [
                  h("span", { class: "help-map-dot" }),
                  "子节点"
                ]),
                h("div", { class: "help-map-node is-child" }, [
                  h("span", { class: "help-map-dot" }),
                  "子节点"
                ])
              ]),
              h("div", { class: "help-map-unfiled" }, "未归类区（有未归类节点时显示在画布底部）")
            ]),
            h("div", { class: "help-map-panel" }, [
              h("div", { class: "help-map-panel-title" }, [badge(4), "属性面板"]),
              h("div", { class: "help-map-field" }, "标题"),
              h("div", { class: "help-map-field" }, "时刻"),
              h("div", { class: "help-map-field is-tall" }, "正文"),
              h("div", { class: "help-map-field" }, "媒体 / 链接 / 标记色")
            ])
          ]),
          h("div", { class: "help-map-status" }, [
            badge(5),
            "状态栏：页数 / 时间轴数 / 节点数 / 保存状态"
          ])
        ]
      );
      const legend = [
        {
          n: 1,
          title: "顶栏",
          text: "分三区排布：左侧是「文件」下拉菜单（新建、打开、另存为、自动保存开关、草稿、Markdown、打印视图）与快捷保存；中间是撤销重做、「视图」菜单（纵向 / 横向 / 鱼骨图、连接线样式、节点主题）与画布缩放；右侧是收藏时间轴跳转（Alt+1 ~ Alt+9）、搜索、设置与帮助。"
        },
        {
          n: 2,
          title: "页面标签",
          text: "一个项目可以有多页；点标签切换页面，双击标签改名，拖动标签可调整顺序，点「＋」新建页面，右键有更多页面操作；标签较多时支持鼠标滚轮横向滚动。"
        },
        {
          n: 3,
          title: "画布",
          text: "每条时间轴是一条主轴，支持三种视图：纵向（自上而下，支持 4 种连接线）、横向（自左向右上下交替展开，支持圆角/直角折线）与鱼骨图（60° 斜向分支上下交替展开，固定鱼骨斜折线）。可以拖拽排序 / 变成子节点，按 Ctrl+F 居中聚焦当前选中节点或时间轴，Alt+悬停出现新增加号，空白处右键有画布菜单。"
        },
        {
          n: 4,
          title: "属性面板",
          text: "选中节点或时间轴后，在右侧修改标题、时刻、正文、媒体、链接、标记色，输入时画布实时同步。拖动左侧分隔条可调整面板宽度（双击恢复默认），也可点击按钮一键收起或展开。"
        },
        {
          n: 5,
          title: "状态栏",
          text: "左侧显示页数、时间轴数、节点数、未关联素材数与保存状态；右侧会根据当前操作显示随自定义快捷键同步的按键提示，可随时关闭或重新打开。"
        }
      ];
      return h("div", { class: "help-pane", "data-pane": "layout" }, [
        h("h3", { class: "help-pane-title" }, "界面布局一览"),
        h("p", { class: "help-pane-lead" }, "整个编辑界面由五块组成。先认位置，再看下面的快速上手。"),
        map,
        h(
          "div",
          { class: "help-legend" },
          legend.map(
            (it) => h("div", { class: "help-legend-item" }, [
              badge(it.n),
              h("div", null, [
                h("div", { class: "help-legend-title" }, it.title),
                h("div", { class: "help-legend-text" }, it.text)
              ])
            ])
          )
        )
      ]);
    }
    function buildStartTab() {
      return h("div", { class: "help-pane", "data-pane": "start" }, [
        h("h3", { class: "help-pane-title" }, "快速上手"),
        h("p", { class: "help-pane-lead" }, "从空白到一份可打印的时间轴，通常只需要下面几步。"),
        h("ol", { class: "help-steps" }, [
          stepCard(
            1,
            "新建或打开项目",
            "点顶栏「新建」开始空白项目，或点「打开」选择本地 zip 项目包。当前有未保存修改时会先询问是否放弃。"
          ),
          stepCard(
            2,
            "增插节点",
            `按住 Alt 把鼠标停在节点上，点上 / 下加号新增同级、点右方加号新增子节点；也可以选中节点后按 ${kbdOf("node.addAfter")} 新增同级、按 ${kbdOf("node.addChild")} 新增子节点。`
          ),
          stepCard(
            3,
            "面板编辑",
            "选中节点，在右侧属性面板改标题、时刻、正文、媒体与链接；双击节点标题或卡片空白处可快速改名。"
          ),
          stepCard(
            4,
            "拖拽整理",
            `拖动卡片：靠上 / 靠下是排序，拖到中间成为子节点，拖到轴空白处回到顶层。选中后可用 ${kbdOf("node.moveUp")} / ${kbdOf("node.moveDown")} 在同级里挪动。`
          ),
          stepCard(
            5,
            "保存或存草稿",
            `顶栏「保存」写回本地 zip（${kbdOf("project.save")}），「另存为」换位置（${kbdOf("project.saveAs")}）；「草稿」把当前内容存进浏览器本地（${kbdOf("drafts.open")}），不打包、不下载。`
          ),
          stepCard(
            6,
            "打印 / PNG / Markdown",
            `点「打印视图」（${kbdOf("print.open")}）预览并打印 / 存为 PDF / 导出 PNG；点「Markdown」可导入导出 Markdown 或带媒体的 zip。`
          )
        ]),
        h("div", { class: "help-tip" }, [
          h("strong", null, "小提示："),
          "页面底部状态栏会一直显示常用按键；本页的按键会跟着「设置 → 快捷键」实时更新。"
        ])
      ]);
    }
    function buildDraftsTab() {
      return h("div", { class: "help-pane", "data-pane": "drafts" }, [
        h("h3", { class: "help-pane-title" }, "草稿与合并"),
        h(
          "p",
          { class: "help-pane-lead" },
          "草稿是浏览器本地的临时工作副本；zip 才是可以移动、分享的项目文件。"
        ),
        h("div", { class: "help-cards" }, [
          infoCard(
            "双态草稿记录了什么",
            "草稿区分「已保存 / 未保存修改」两种状态，只保存文字与结构（不含图片 / 视频 / 音频字节）。如果当前项目已经保存过本地 zip，还会记下本地文件句柄、文件名和当时的内容基准。"
          ),
          infoCard(
            "本地句柄三方比较",
            "打开带本地位置的草稿时，应用会读取本地 zip，与草稿、基准快照做三方比较：只有一边改过的字段和节点自动合并；两边改成不同值、一边删除一边修改、两边移到不同位置或排出不同顺序时，列出全部冲突。"
          ),
          infoCard(
            "冲突逐项选择与覆盖",
            "每项冲突都可以选择「本地」或「草稿」，也支持批量选择。你可以「合并并写回本地」，或二次确认后「用草稿完全覆盖本地」，也可「取消」保持不变。写回时会保留本地包中同 ID 的嵌入素材字节。"
          ),
          infoCard(
            "写回前备份与一键撤销",
            "每次写回前自动保留一份原本地 zip 与草稿状态（只留最新一份）。写回后的提示条可点「撤销写回」，草稿列表底部也有「恢复备份」入口；本地文件被移动、删除或损坏时，可重新选择或仅恢复草稿内容。"
          )
        ]),
        h("div", { class: "help-tip" }, [
          h("strong", null, "注意："),
          "草稿存在当前浏览器里，不会跨设备同步；换电脑或清理浏览器数据前，请先保存 zip 项目包。"
        ])
      ]);
    }
    function buildFontsTab() {
      return h("div", { class: "help-pane", "data-pane": "fonts" }, [
        h("h3", { class: "help-pane-title" }, "字体与排版"),
        h(
          "p",
          { class: "help-pane-lead" },
          "字体库与排版设置属于整个应用，所有项目共用，保存在应用根目录。"
        ),
        h("div", { class: "help-cards" }, [
          infoCard(
            "全局字体库",
            "到「设置 → 字体」上传 woff2 / woff / ttf / otf 字体文件，二进制保存在应用根目录 fonts/，清单与 SHA-256 哈希写入 settings.json。可修改显示名称或删除；相同内容的字体自动去重，损坏或不支持的文件不会被加入。"
          ),
          infoCard(
            "四角色独立排版",
            "界面：顶栏、页面标签、属性面板、弹窗、菜单等；标题：节点标题、时间轴标题、打印标题；正文：节点正文；时刻：节点上的时刻标签。每个角色都能独立设置字体、字号、字重、行高，修改后立即生效。"
          ),
          infoCard(
            "打印与 PNG 同步生效",
            "内容角色同时作用于画布、打印 / PDF 和 PNG 导出。字体加载完成后卡片与连接线会自动重新测量；PNG 导出会直接使用对应角色字体并将自定义字体内嵌进图片，避免导出后字体走样。"
          ),
          infoCard(
            "换机安全回退",
            "字体不写进项目 zip，换电脑或把项目分享给别人时，缺少或校验不符的字体会提示并安全回退到默认系统字体。删除正在使用的字体时，仅将该角色的字体族回退默认，字号、字重、行高完整保留。"
          )
        ]),
        h("div", { class: "help-tip" }, [
          h("strong", null, "提示："),
          "字体上传需要先绑定应用根目录并获得写入权限；请只上传你有权使用的字体文件。"
        ])
      ]);
    }
    function buildShortcutBox() {
      const wrap2 = h("div", { class: "help-shortcuts" });
      const bindings = currentBindings();
      const groups = [
        { id: "global", title: "全局命令", hint: "带 Ctrl / Alt，在输入框里也能用" },
        { id: "canvas", title: "画布编辑命令", hint: "在画布上或选中节点时生效" }
      ];
      for (const group of groups) {
        const rows = SHORTCUT_ACTIONS.filter((a) => a.group === group.id).map((action) => {
          const combo = bindings[action.id];
          const text = combo ? formatCombo(combo) : "未绑定";
          const risky = Boolean(combo && isRiskyShortcut(combo));
          return h("tr", { "data-shortcut-row": action.id }, [
            h("td", { class: "help-sc-label" }, action.label),
            h("td", { class: "help-sc-key" }, [
              h("kbd", { class: combo ? "" : "is-unbound" }, text),
              risky ? h("span", { class: "shortcut-risk" }, "浏览器可能占用") : null
            ])
          ]);
        });
        wrap2.appendChild(
          h("section", { class: "help-sc-group" }, [
            h("h4", { class: "help-sc-title" }, `${group.title} · ${group.hint}`),
            h("table", { class: "help-sc-table" }, [h("tbody", null, rows)])
          ])
        );
      }
      return wrap2;
    }
    function buildShortcutsTab() {
      shortcutBox = h("div", { class: "help-sc-box" }, [buildShortcutBox()]);
      return h("div", { class: "help-pane", "data-pane": "shortcuts" }, [
        h("h3", { class: "help-pane-title" }, "快捷键速查"),
        h(
          "p",
          { class: "help-pane-lead" },
          "下面显示的是当前生效的绑定（未绑定项会明确标注）。想修改，请点击下方按钮前往「设置 → 快捷键」，配置保存在应用根目录的 settings.json。"
        ),
        shortcutBox,
        h("div", { class: "help-tip" }, [
          h("strong", null, "收藏快速跳转："),
          "按 ",
          h("kbd", null, "Alt+1"),
          " ~ ",
          h("kbd", null, "Alt+9"),
          " 可跨页快速跳转并居中聚焦第 1 ~ 9 条收藏的时间轴（该组按键为内置保留快捷键，不可改绑）。"
        ]),
        h("div", { class: "help-pane-actions" }, [
          h(
            "button",
            {
              class: "btn btn-primary",
              type: "button",
              "data-action": "open-shortcut-settings",
              onClick: () => {
                onOpenSettings?.("shortcuts");
              }
            },
            "前往快捷键设置"
          )
        ])
      ]);
    }
    const tabs = [
      { id: "layout", label: "界面布局", build: buildLayoutTab },
      { id: "start", label: "快速上手", build: buildStartTab },
      { id: "drafts", label: "草稿与合并", build: buildDraftsTab },
      { id: "fonts", label: "字体与排版", build: buildFontsTab },
      { id: "shortcuts", label: "快捷键速查", build: buildShortcutsTab }
    ];
    function focusables() {
      if (!overlay) return [];
      const list2 = overlay.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      return Array.from(list2).filter(
        (el) => !el.disabled && el.offsetParent !== null
      );
    }
    function onKey(ev) {
      if (!overlay) return;
      if (dialog.openCount > 0) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        close();
        return;
      }
      if (ev.key === "Tab") {
        const list2 = focusables();
        if (list2.length === 0) return;
        const first = list2[0];
        const last = list2[list2.length - 1];
        if (!first || !last) return;
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) {
        const k = ev.key.toLowerCase();
        if (k !== "r" && k !== "c" && k !== "a" && k !== "f12") {
          ev.stopPropagation();
        }
      }
    }
    function selectTab(id) {
      activeTab = id;
      if (!overlay) return;
      overlay.querySelectorAll(".help-nav-btn").forEach((btn) => {
        const on = btn.dataset.tab === id;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-selected", String(on));
      });
      const paneBox = overlay.querySelector(".help-content");
      if (!paneBox) return;
      clear(paneBox);
      shortcutBox = null;
      const def2 = tabs.find((t) => t.id === id) ?? tabs[0];
      if (def2) {
        paneBox.appendChild(def2.build());
      }
      paneBox.scrollTop = 0;
    }
    function refreshShortcuts() {
      if (!overlay) return;
      const hint = overlay.querySelector(".help-shortcut-hint");
      if (hint) {
        hint.textContent = `打开帮助：${kbdOf("help.open")}`;
      }
      if (shortcutBox) {
        clear(shortcutBox);
        shortcutBox.appendChild(buildShortcutBox());
      }
    }
    function markSeen() {
      if (workspace.status === "ready") {
        if (workspace.getSettings().onboarding.helpSeen === true) {
          clearLocalSeen();
          return;
        }
        void workspace.saveSettings((draft) => {
          draft.onboarding.helpSeen = true;
        }).then((saved) => {
          if (saved) clearLocalSeen();
          else setLocalSeen();
        });
        return;
      }
      setLocalSeen();
    }
    function open(openOpts = {}) {
      if (overlay) {
        if (openOpts.tab) selectTab(openOpts.tab);
        return Promise.resolve();
      }
      if (openOpts.tab) {
        activeTab = openOpts.tab;
      }
      lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      overlay = h("div", {
        class: "help-overlay",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": "功能介绍与界面布局",
        "data-auto": openOpts.auto ? "1" : ""
      });
      const page = h("div", { class: "help-page" });
      const header = h("header", { class: "help-header" }, [
        h("div", null, [
          h("h2", { class: "help-title" }, "时间轴编辑工具 · 功能介绍"),
          h(
            "p",
            { class: "help-subtitle" },
            "界面布局、快速上手、草稿与合并、字体与排版说明，以及当前生效的快捷键速查。"
          )
        ]),
        h("div", { class: "help-header-actions" }, [
          h("span", { class: "help-shortcut-hint" }, `打开帮助：${kbdOf("help.open")}`),
          h(
            "button",
            {
              class: "btn help-close",
              type: "button",
              "data-action": "help-close",
              title: "关闭帮助（Esc）",
              onClick: () => close()
            },
            "关闭（Esc）"
          )
        ])
      ]);
      const nav = h(
        "nav",
        { class: "help-nav", role: "tablist", "aria-label": "帮助目录" },
        tabs.map(
          (t) => h(
            "button",
            {
              class: `help-nav-btn${t.id === activeTab ? " is-active" : ""}`,
              type: "button",
              role: "tab",
              "aria-selected": String(t.id === activeTab),
              "data-tab": t.id,
              onClick: () => selectTab(t.id)
            },
            t.label
          )
        )
      );
      const content = h("div", { class: "help-content" });
      page.appendChild(header);
      page.appendChild(h("div", { class: "help-body" }, [nav, content]));
      overlay.appendChild(page);
      document.body.appendChild(overlay);
      document.body.classList.add("help-open");
      window.addEventListener("keydown", onKey, true);
      shortcutBox = null;
      selectTab(activeTab);
      const closeBtn = overlay.querySelector(".help-close");
      closeBtn?.focus();
      return new Promise((resolve) => {
        closeResolve = resolve;
      });
    }
    function close() {
      if (!overlay) return;
      const box = overlay;
      overlay = null;
      shortcutBox = null;
      window.removeEventListener("keydown", onKey, true);
      box.remove();
      document.body.classList.remove("help-open");
      if (lastFocus) {
        try {
          lastFocus.focus();
        } catch {
        }
      }
      lastFocus = null;
      markSeen();
      const resolve = closeResolve;
      closeResolve = null;
      resolve?.();
    }
    function maybeAutoShow() {
      if (autoShown || overlay) return;
      if (workspace.status !== "ready") return;
      if (workspace.getSettings().onboarding.helpSeen === true) {
        clearLocalSeen();
        return;
      }
      autoShown = true;
      if (getLocalSeen()) {
        void workspace.saveSettings((draft) => {
          draft.onboarding.helpSeen = true;
        }).then((ok) => {
          if (ok) clearLocalSeen();
        });
        return;
      }
      void open({ auto: true });
    }
    return {
      open,
      close,
      selectTab,
      refreshShortcuts,
      maybeAutoShow,
      get isOpen() {
        return overlay !== null;
      }
    };
  }

  // src/ui/features/install-features.ts
  function isCancelError(err) {
    if (!err || typeof err !== "object") return false;
    const name = "name" in err ? String(err.name ?? "") : "";
    return name === "AbortError";
  }
  function errorMessage3(err) {
    return err instanceof Error ? err.message : String(err ?? "未知错误");
  }
  function createDraftFsioBridge(fsio) {
    return {
      get fileName() {
        return fsio.fileName;
      },
      get handle() {
        return fsio.handle;
      },
      get baseJson() {
        return fsio.baseJson;
      },
      readDirectory: (handle) => fsio.readDirectory(handle),
      writeProjectToDirectory: (handle, project, extraBytes) => fsio.writeProjectToDirectory(handle, project, extraBytes),
      adoptDirectory: (handle, name, baseJson) => fsio.adoptDirectory(handle, name, baseJson),
      adoptFileName: (name) => fsio.adoptFileName(name),
      setBase: (json) => fsio.setBase(json),
      downloadBytes: (bytes, name, mime) => fsio.downloadBytes(bytes, name, mime),
      pickProjectDirectory: () => fsio.pickProjectDirectory()
    };
  }
  function installFeatures(controller) {
    const { store, assets, dialog, toast } = controller;
    let unsubWorkspace = null;
    let unsubStoreAutoSave = null;
    let helpCloseObserver = null;
    let autoSaveFileTimer = null;
    let autoSavingFile = false;
    let pendingDraftToastReminder = false;
    const AUTO_SAVE_FILE_DEBOUNCE_MS = 1500;
    function cancelAutoSaveFileTimer() {
      if (autoSaveFileTimer !== null) {
        clearTimeout(autoSaveFileTimer);
        autoSaveFileTimer = null;
      }
    }
    function isAutoSaveOn() {
      return workspace ? workspace.getSettings().preferences.autoSave !== false : true;
    }
    function canAutoSaveToHandle() {
      return isAutoSaveOn() && fsio.hasHandle;
    }
    function scheduleAutoSaveFile() {
      cancelAutoSaveFileTimer();
      if (!canAutoSaveToHandle() || !store.isDirty() || autoSavingFile) return;
      autoSaveFileTimer = setTimeout(() => {
        autoSaveFileTimer = null;
        void runAutoSaveFile();
      }, AUTO_SAVE_FILE_DEBOUNCE_MS);
    }
    async function runAutoSaveFile() {
      if (!canAutoSaveToHandle() || !store.isDirty() || autoSavingFile) return;
      const targetHandle = fsio.handle;
      if (!targetHandle) return;
      let granted = true;
      if (typeof targetHandle.queryPermission === "function") {
        try {
          granted = await targetHandle.queryPermission({ mode: "readwrite" }) === "granted";
        } catch {
          granted = false;
        }
      }
      if (!granted) {
        drafts.schedule();
        return;
      }
      autoSavingFile = true;
      try {
        const res = await fsio.save();
        store.markSaved("file", void 0, res.savedRev);
        await projectRegistry.upsert(store.project, res.dirHandle, { id: fsio.projectId || void 0 });
        await drafts.afterFileSave(res.savedRev);
      } catch {
        drafts.schedule();
      } finally {
        autoSavingFile = false;
        if (canAutoSaveToHandle() && store.isDirty()) {
          scheduleAutoSaveFile();
        }
      }
    }
    function maybeShowUnsavedDraftReminder(force = false) {
      if (!isAutoSaveOn() || fsio.fileName || fsio.hasHandle) return;
      if (!force && !pendingDraftToastReminder) return;
      const toastEl = document.getElementById("toast");
      const toastBusy = Boolean(toastEl?.classList.contains("is-visible"));
      if (toastBusy || dialog.openCount > 0) {
        pendingDraftToastReminder = true;
        return;
      }
      pendingDraftToastReminder = false;
      toast.show("当前项目尚未保存为项目文件夹，已自动保存至「草稿列表」");
    }
    function reportError(title, err) {
      console.error(err);
      return dialog.alert({ title, message: errorMessage3(err) });
    }
    function announceLoad(result) {
      const lines = [];
      if (result.warnings.length > 0) {
        lines.push(...result.warnings);
      }
      if (result.missing > 0) {
        lines.push(`有 ${result.missing} 个素材需要重新关联（右侧面板 → 重新关联缺失素材）`);
      }
      if (lines.length > 0) {
        toast.show(`已打开 ${result.name || "项目"}：${lines.join("；")}`, {
          kind: "warn",
          duration: 6e3
        });
        return;
      }
      toast.show(`已打开 ${result.name || "项目"}`);
    }
    function announceSave(result) {
      let message = `已保存到项目文件夹「${result.name}」`;
      if (result.skipped > 0) {
        message += `；有 ${result.skipped} 个待复制素材本次会话里没有内容，未写入`;
      }
      toast.show(message, result.skipped > 0 ? { kind: "warn" } : void 0);
    }
    let workspace;
    const getRootDir = () => workspace && workspace.status === "ready" ? workspace.getHandle() : null;
    const fsio = createProjectFsio({
      store,
      assets,
      confirmOverwriteDirty: () => controller.actions.confirmDiscard("打开别的项目"),
      confirmOverwriteProject: (folderName) => dialog.confirm({
        title: "覆盖已有项目？",
        message: `文件夹「${folderName}」中已存在 timeline.json，保存将覆盖该文件夹中的项目内容。确定继续吗？`,
        okLabel: "覆盖保存",
        cancelLabel: "取消",
        danger: true
      })
    });
    const projectRegistry = createProjectRegistry({ getRootDir });
    const draftDb2 = createDraftDb({ getRootDir });
    const draftFsio = createDraftFsioBridge(fsio);
    let drafts;
    const draftMerge = createDraftMergeModal({
      db: draftDb2,
      fsio: draftFsio,
      dialog,
      toast,
      assets,
      isDirty: () => store.isDirty(),
      confirmDiscard: (what) => controller.actions.confirmDiscard(what),
      onApplyRecord: (prev, applyOpts) => {
        drafts.applyRecord(prev, applyOpts);
      }
    });
    drafts = createDraftSession({
      store,
      db: draftDb2,
      fsio: draftFsio,
      assets,
      dialog,
      toast,
      merge: draftMerge,
      isAutoSaveEnabled: () => isAutoSaveOn(),
      onAutoDraftWritten: (_record, firstInSession) => {
        controller.topbarStatus.render();
        if (!fsio.fileName && !fsio.hasHandle && isAutoSaveOn() && (firstInSession || pendingDraftToastReminder)) {
          maybeShowUnsavedDraftReminder(firstInSession);
        }
      }
    });
    const draftList = createDraftListModal(drafts);
    unsubStoreAutoSave = store.subscribe((info) => {
      if (info.transient || info.origin === "io" || info.origin === "select") return;
      if (!store.isDirty()) {
        cancelAutoSaveFileTimer();
        return;
      }
      if (canAutoSaveToHandle()) {
        scheduleAutoSaveFile();
      }
    });
    let isOpening = false;
    async function openDirectoryFlow(dirHandle) {
      if (isOpening) return null;
      isOpening = true;
      try {
        if (store.isDirty()) {
          const ok = await controller.actions.confirmDiscard("打开别的项目");
          if (!ok) return null;
        }
        const permitted = await ensureDirPermission(dirHandle, "readwrite");
        if (!permitted) {
          await ensureDirPermission(dirHandle, "read");
        }
        const result = await fsio.openDirectory(dirHandle);
        await projectRegistry.upsert(result.project, dirHandle, {
          id: fsio.projectId || void 0
        });
        await drafts.abandonCurrent();
        controller.actions.refresh();
        announceLoad(result);
        return result;
      } catch (err) {
        if (!isCancelError(err)) {
          await reportError("打开失败", err);
        }
        return null;
      } finally {
        isOpening = false;
      }
    }
    async function browseAndOpenProject() {
      if (isOpening) return null;
      isOpening = true;
      try {
        if (store.isDirty()) {
          const ok = await controller.actions.confirmDiscard("打开别的项目");
          if (!ok) return null;
        }
        const result = await fsio.open();
        if (!result || !result.dirHandle) return null;
        await projectRegistry.upsert(result.project, result.dirHandle, {
          id: fsio.projectId || void 0
        });
        await drafts.abandonCurrent();
        controller.actions.refresh();
        announceLoad(result);
        return result;
      } catch (err) {
        if (!isCancelError(err)) {
          await reportError("打开失败", err);
        }
        return null;
      } finally {
        isOpening = false;
      }
    }
    const projectList = createProjectListModal({
      registry: projectRegistry,
      dialog,
      toast,
      getCurrentFolderName: () => fsio.fileName,
      onOpenDirectory: async (handle) => await openDirectoryFlow(handle) !== null,
      onBrowseLocal: async () => await browseAndOpenProject() !== null,
      onNewProject: () => controller.actions.newProject()
    });
    async function openProjectFlow() {
      await projectList.open();
    }
    async function saveProjectFlow() {
      try {
        const result = await fsio.save();
        store.markSaved("file", void 0, result.savedRev);
        await projectRegistry.upsert(store.project, result.dirHandle, {
          id: fsio.projectId || void 0
        });
        await drafts.afterFileSave(result.savedRev);
        announceSave(result);
        return result;
      } catch (err) {
        if (!isCancelError(err)) {
          await reportError("保存失败", err);
        }
        return null;
      }
    }
    async function saveProjectAsFlow() {
      const decision = await importer.askEmbedBeforeSaveAs();
      if (!decision) return null;
      let converted = false;
      let wasDirty = false;
      try {
        const pickedDir = await fsio.pickDirectoryForSave();
        if (!pickedDir) return null;
        if (decision.mode === "embed" && decision.assetIds.length > 0) {
          wasDirty = store.isDirty();
          converted = store.embedPathAssets(decision.assetIds) > 0;
        }
        const result = await fsio.saveToDirectory(pickedDir, {
          ensureSubfolderIfNonEmpty: true,
          forceAllAssets: true
        });
        store.markSaved("file", void 0, result.savedRev);
        await projectRegistry.upsert(store.project, result.dirHandle, {
          id: fsio.projectId || void 0
        });
        await drafts.afterFileSave(result.savedRev);
        announceSave(result);
        return result;
      } catch (err) {
        if (converted) {
          store.undo();
          if (!wasDirty && store.isDirty()) {
            store.markSaved("file", void 0, store.rev);
          }
        }
        if (!isCancelError(err)) {
          await reportError("保存失败", err);
        }
        return null;
      }
    }
    const player = createMediaPlayer({ store, assets, toast });
    const importer = createMediaImporter({
      store,
      assets,
      fsio,
      dialog,
      toast,
      getStoragePolicy: () => {
        const pref = workspace.getSettings().preferences;
        return {
          policy: pref.assetStoragePolicy,
          thresholdMb: pref.assetThresholdMb
        };
      },
      onRememberPolicy: async (policy) => {
        if (workspace.status !== "ready") return false;
        return await workspace.saveSettings((draft) => {
          draft.preferences.assetStoragePolicy = policy;
        });
      },
      onRefresh: () => {
        controller.actions.refresh();
      }
    });
    const markdownUi = createMarkdownUi({
      store,
      assets,
      dialog,
      toast,
      confirmDiscard: (what) => controller.actions.confirmDiscard(what),
      onProjectReplaced: () => {
        fsio.adoptFileName("");
        void drafts.abandonCurrent();
        controller.actions.refresh();
      }
    });
    let fonts;
    let settingsModal;
    let helpModal;
    let print;
    let prevAutoSaveOn = true;
    function syncSettingsUi(settings) {
      const pref = settings.preferences;
      store.setViewDefaults({
        view: pref.defaultView,
        connector: pref.defaultConnector,
        theme: pref.defaultTheme
      });
      const nextAutoSaveOn = pref.autoSave !== false;
      if (nextAutoSaveOn !== prevAutoSaveOn) {
        prevAutoSaveOn = nextAutoSaveOn;
        if (!nextAutoSaveOn) {
          cancelAutoSaveFileTimer();
          drafts.cancelPending();
        } else if (store.isDirty()) {
          if (fsio.hasHandle) {
            scheduleAutoSaveFile();
          } else {
            drafts.schedule();
          }
        }
      }
      fonts.applyTypographyCssVars(settings);
      void fonts.refresh(settings);
      controller.topbarStatus.syncShortcutTitles();
      controller.topbarStatus.render();
      helpModal.refreshShortcuts();
    }
    function maybeShowOnboardingHelp() {
      if (workspace.status !== "ready") return;
      if (settingsModal.isOpen || dialog.openCount > 0 || print.isOpen) return;
      helpModal.maybeAutoShow();
    }
    workspace = createWorkspaceManager({
      toast,
      onSettingsChange: (settings) => {
        syncSettingsUi(settings);
      }
    });
    fonts = createFontsRuntime({
      workspace,
      toast,
      onTypographyApplied: () => {
        controller.canvasView.zoom.syncSizer();
        controller.canvasView.connectors.schedule();
      },
      onChange: () => {
        if (print.isOpen) {
          const printRoot = document.getElementById("print-root");
          if (printRoot) {
            renderPrintOutline(
              printRoot,
              store,
              assets,
              print.scope ?? { mode: "page", pageId: store.activePage().id }
            );
          }
        }
      }
    });
    settingsModal = createSettingsModal({
      workspace,
      fonts,
      dialog,
      toast,
      onShortcutsChanged: () => {
        controller.topbarStatus.syncShortcutTitles();
        controller.topbarStatus.render();
        helpModal.refreshShortcuts();
      }
    });
    helpModal = createHelpModal({
      workspace,
      dialog,
      getBindings: () => workspace.getSettings().shortcuts,
      onOpenSettings: (tab) => {
        void settingsModal.open({ tab });
      }
    });
    print = createPrintFeature({
      store,
      assets,
      dialog,
      toast,
      getTypography: () => workspace.getSettings().typography.roles,
      getFontFamilyForRole: (role) => fonts.getFontFamilyForRole(role)
    });
    unsubWorkspace = workspace.subscribe((state) => {
      if (state.status === "ready") {
        void projectRegistry.syncFromRoot();
        maybeShowOnboardingHelp();
      }
    });
    controller.registerFeatures({
      openProject: openProjectFlow,
      saveProject: saveProjectFlow,
      saveProjectAs: saveProjectAsFlow,
      openDrafts: () => draftList.openDraftsModal(),
      openMarkdown: () => markdownUi.openEntryModal(),
      openPrintPreview: () => print.open(),
      openSettings: () => settingsModal.open(),
      openHelp: () => helpModal.open(),
      importMediaFiles: (nodeId, files) => importer.importMediaFiles(nodeId, files),
      requestImportMedia: (nodeId, acceptKind) => {
        void importer.requestImportMedia(nodeId, acceptKind);
      },
      relinkMissingAssets: (assetId) => {
        void importer.relinkFlow(assetId);
      },
      embedPathAssetsFlow: (assetIds) => {
        importer.embedPathAssetsFlow(assetIds);
      },
      openMediaPreview: (assetId, nodeId) => {
        player.open(assetId, nodeId);
      },
      getFileName: () => fsio.fileName,
      getDraftSavedHint: () => isAutoSaveOn() && !fsio.fileName && !fsio.hasHandle && drafts.hasAutoDraft ? "草稿含自动保存项目" : "",
      getAutoSaveEnabled: () => isAutoSaveOn(),
      getHasAutoDraft: () => isAutoSaveOn() && !fsio.fileName && !fsio.hasHandle && drafts.hasAutoDraft,
      getShortcuts: () => workspace.getSettings().shortcuts,
      isOverlayOpen: () => player.isOpen || helpModal.isOpen,
      isPrintOpen: () => print.isOpen,
      closePrint: () => print.close(),
      printNow: () => {
        void print.printNow();
      },
      onProjectReset: async () => {
        fsio.reset();
        await drafts.abandonCurrent();
      },
      onBeforeUnloadFlush: () => {
        void drafts.flush();
      }
    });
    function scheduleStartupRecovery() {
      const runCheck = () => {
        if (dialog.openCount > 0 || helpModal.isOpen) return;
        void drafts.checkStartupRecovery();
      };
      if (helpModal.isOpen && typeof MutationObserver !== "undefined") {
        helpCloseObserver?.disconnect();
        helpCloseObserver = new MutationObserver(() => {
          if (!helpModal.isOpen) {
            helpCloseObserver?.disconnect();
            helpCloseObserver = null;
            queueMicrotask(runCheck);
          }
        });
        helpCloseObserver.observe(document.body, {
          attributes: true,
          attributeFilter: ["class"]
        });
        return;
      }
      queueMicrotask(runCheck);
    }
    const btnAutoSaveToggle = document.getElementById("btn-autosave-toggle");
    const onAutoSaveToggleClick = () => {
      const nextOn = !isAutoSaveOn();
      if (!nextOn) {
        cancelAutoSaveFileTimer();
        drafts.cancelPending();
      }
      void workspace.setAutoSaveQuick(nextOn).then((ok) => {
        if (!ok) return;
        controller.topbarStatus.render();
        if (nextOn && !fsio.hasHandle && !fsio.fileName) {
          toast.show("已开启自动保存：未保存为项目文件夹前，修改将自动存入「草稿列表」");
        } else if (!nextOn) {
          toast.show("已关闭自动保存，请记得手动按 Ctrl+S 保存");
        }
      });
    };
    btnAutoSaveToggle?.addEventListener("click", onAutoSaveToggleClick);
    const readyPromise = (async () => {
      try {
        await workspace.init();
        if (workspace.status === "ready") {
          await projectRegistry.syncFromRoot();
        }
        const pref = workspace.getSettings().preferences;
        store.setViewDefaults({
          view: pref.defaultView,
          connector: pref.defaultConnector,
          theme: pref.defaultTheme
        });
        if (store.isInitialBlank() && !store.isDirty() && !fsio.fileName) {
          store.setView(pref.defaultView);
          store.setConnector(pref.defaultConnector);
          store.setTheme(pref.defaultTheme);
        }
        fonts.init();
        await fonts.ready();
        workspace.syncBanner();
        controller.topbarStatus.syncShortcutTitles();
        controller.topbarStatus.render();
        helpModal.refreshShortcuts();
        maybeShowOnboardingHelp();
      } catch (err) {
        console.warn("应用工作空间初始化异常：", errorMessage3(err));
      } finally {
        scheduleStartupRecovery();
      }
    })();
    function destroy() {
      cancelAutoSaveFileTimer();
      btnAutoSaveToggle?.removeEventListener("click", onAutoSaveToggleClick);
      unsubStoreAutoSave?.();
      unsubStoreAutoSave = null;
      helpCloseObserver?.disconnect();
      helpCloseObserver = null;
      unsubWorkspace?.();
      unsubWorkspace = null;
      print.destroy();
      importer.destroy();
      player.destroy();
      drafts.dispose();
    }
    return {
      fsio,
      projectRegistry,
      projectList,
      importer,
      player,
      draftDb: draftDb2,
      drafts,
      draftList,
      draftMerge,
      markdownUi,
      print,
      png: {
        exportOutlineToPng,
        downloadOutlinePng
      },
      workspace,
      fonts,
      settingsModal,
      helpModal,
      readyPromise,
      openDirectoryFlow,
      browseAndOpenProject,
      destroy
    };
  }

  // src/app.ts
  enablePatches();
  window.TLCore = core_exports;
  function bootstrapApp() {
    if (typeof document === "undefined" || !document.getElementById("canvas")) {
      return null;
    }
    const controller = createAppController();
    const installed = installFeatures(controller);
    const tlGlobal = {
      store: controller.store,
      assets: controller.assets,
      ui: {
        toast: controller.toast,
        dialog: controller.dialog
      },
      menu: controller.menu,
      search: controller.searchModal,
      zoom: controller.canvasView.zoom,
      canvas: controller.canvasView,
      unfiled: controller.unfiledWorkbench,
      unfiledResizer: controller.unfiledResizer,
      panel: controller.panel,
      actions: controller.actions,
      core: core_exports,
      registerFeatures: controller.registerFeatures,
      controller,
      // 第 4 阶段五大功能模块
      fsio: installed.fsio,
      projectRegistry: installed.projectRegistry,
      projectList: installed.projectList,
      importer: installed.importer,
      player: installed.player,
      draftDb: installed.draftDb,
      drafts: installed.drafts,
      draftList: installed.draftList,
      draftMerge: installed.draftMerge,
      markdownUi: installed.markdownUi,
      print: installed.print,
      png: installed.png,
      workspace: installed.workspace,
      fonts: installed.fonts,
      settingsModal: installed.settingsModal,
      helpModal: installed.helpModal,
      readyPromise: installed.readyPromise
    };
    window.TL = tlGlobal;
    return controller;
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        bootstrapApp();
      }, { once: true });
    } else {
      bootstrapApp();
    }
  }
  return __toCommonJS(app_exports);
})();

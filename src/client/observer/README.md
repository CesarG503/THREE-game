# VIPER Observer

Observer has a full view for flying and following, and a small corner view that continues while the player controls the game. The full view shares the gameplay render and saves the gameplay camera when entered; its position, orientation, up vector and lens are restored when leaving full view. The small view uses the same renderer in a scissored second pass.

Opening requires editor mode and either map editing permission or an allowed spectator role. This grant is checked after closing the construction menu. While open, changing away from editor mode closes the observer; a spectator grant is also rechecked when role permission changes. Blur and text focus do not revoke an editing grant. The `window.viperObserver` request, capture, targets and cameras bridge remains available while the view is open.

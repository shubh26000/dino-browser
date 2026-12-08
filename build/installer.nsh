!macro customInit
  # Dino 2.0.0 sends --updated without /S from Restart to update.
  ${If} ${isUpdated}
    SetSilent silent
  ${EndIf}
!macroend
